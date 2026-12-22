"""
Causal window-open and heating detection for one room.

Pure Python without Home Assistant imports. The engine is fed one tick per
minute with the latest value of each input and only ever looks at the past, so
replayed history and live operation give the same result.

Window or door open: in the cold season fresh air makes the temperature and the
absolute humidity (or CO2) fall together within minutes. Closed: the temperature
rebounds from its low, or stops making new lows.

Heating: either mirrors a thermostat, or is inferred from the room warming
(least-squares slope over 30 minutes), optionally backed by the power of the heat
source. An unheated room reports what warms it instead: the sun or the house.
"""

import math
from collections import deque
from collections.abc import Mapping
from dataclasses import dataclass

TICK = 60  # seconds

# Input roles
TEMPERATURE = "temperature"  # °C
HUMIDITY = "humidity"  # %RH
CO2 = "co2"  # ppm
FAST_HUMIDITY = "fast_humidity"  # %RH, only changes are used
OUTDOOR = "outdoor"  # °C, numbered in order of preference: outdoor_000, ...
HVAC_ACTION = "hvac_action"  # hvac_action string of a thermostat
HEAT_POWER = "heat_power"  # kW
SUN_POWER = "sun_power"  # W
SUN_INTENSITY = "sun_intensity"  # %

# Heating modes
HEATING_NONE = "none"
HEATING_THERMOSTAT = "thermostat"
HEATING_INFERRED = "inferred"
HEATING_PASSIVE = "passive"

# Warming sources of an unheated room
WARMING_HOUSE = "house"
WARMING_SUN = "sun"
WARMING_IDLE = "idle"


@dataclass(frozen=True)
class Profile:
    """Window detection thresholds for a kind of room and sensor."""

    window: int  # minutes to look back
    temperature_drop: float  # °C below the recent maximum
    humidity_drop: float  # g/m³ of absolute humidity below the recent maximum
    co2_drop: float  # ppm below the recent maximum
    rebound: float  # °C above the low that means closed
    plateau: int  # minutes without a new low that mean closed
    confirm_close: int  # ticks
    max_open: int  # seconds after which an opening is always considered closed


PROFILES = {
    # Slower or coarser sensor, such as the one in a wall thermostat
    "standard": Profile(10, 0.35, 0.35, 80, 0.10, 4, 2, 40 * 60),
    # Quick, precise sensor
    "sensitive": Profile(5, 0.15, 0.20, 80, 0.10, 8, 3, 4 * 3600),
    # Unheated or glazed room with large temperature swings
    "buffer": Profile(20, 0.80, 0.30, 80, 0.40, 12, 3, 4 * 3600),
}

CONFIRM_OPEN = 2  # ticks the open condition must hold
MIN_DELTA_OUTDOOR = 4.0  # °C the room must be warmer than outdoors

# A second humidity sensor close to the window often reacts minutes earlier. It may
# be uncalibrated, so only changes count and the main sensor has to agree.
FAST_WINDOW = 6  # minutes
FAST_DROP = 3.0  # %RH
FAST_RISE = 1.0  # %RH
FAST_TEMPERATURE_DROP = 0.10  # °C
FAST_HUMIDITY_DROP = 0.25  # g/m³


@dataclass(frozen=True)
class HeatRule:
    """Thresholds for recognizing that a room is warming."""

    on: float  # °C/h
    off: float  # °C/h
    rise: float  # °C above the 30-minute low
    confirm_on: int  # ticks
    confirm_off: int  # ticks
    recover: int  # seconds after an airing in which rewarming is ignored


HEAT_RULES = {
    HEATING_INFERRED: HeatRule(0.15, 0.03, 0.0, 3, 10, 90 * 60),
    HEATING_PASSIVE: HeatRule(0.60, 0.10, 0.4, 2, 5, 0),
}
SLOPE_WINDOW = 30  # minutes
SLOPE_MIN_POINTS = 10

HEAT_POWER_WINDOW = 45  # minutes, bridges the on/off pulses of a heat pump
HEAT_POWER_MIN_POINTS = 5
HEAT_POWER_MIN = 0.15  # kW, below this nothing is being heated
# While no other zone takes the heat, the room is heated when the source delivers
# and the room is not clearly cooling.
DELIVERY_ON = 0.25  # kW
DELIVERY_OFF = 0.15  # kW
DELIVERY_SLOPE_ON = -0.10  # °C/h
DELIVERY_SLOPE_OFF = -0.20  # °C/h

GRACE = 30 * 60  # seconds an input that drops out keeps its last value
SUN_MIN_ELEVATION = 3.0  # degrees


@dataclass(frozen=True)
class RoomConfig:
    """Detection settings of a room."""

    profile: Profile = PROFILES["standard"]
    heating: str = HEATING_NONE
    latitude: float = 0.0
    longitude: float = 0.0
    sun_power_min: float = 500.0  # W
    sun_intensity_min: float = 10.0  # %
    azimuth_min: float = 0.0  # degrees from north
    azimuth_max: float = 360.0


@dataclass(frozen=True)
class Result:
    """Detection result of one tick."""

    available: bool
    window: bool
    opened_at: float | None  # estimated opening time
    temperature_before: float | None
    heating: bool
    warming: str
    slope: float | None  # °C/h


@dataclass(frozen=True)
class _Sample:
    time: float
    temperature: float | None
    humidity: float | None  # absolute, g/m³
    co2: float | None


def sun_position(time: float, latitude: float, longitude: float) -> tuple[float, float]:
    """Return elevation and azimuth of the sun in degrees (NOAA approximation)."""
    days = time / 86400.0 + 2440587.5 - 2451545.0  # since J2000
    anomaly = math.radians((357.529 + 0.98560028 * days) % 360)
    mean_longitude = (280.459 + 0.98564736 * days) % 360
    ecliptic = math.radians(
        mean_longitude + 1.915 * math.sin(anomaly) + 0.020 * math.sin(2 * anomaly)
    )
    obliquity = math.radians(23.439 - 0.00000036 * days)
    right_ascension = math.atan2(
        math.cos(obliquity) * math.sin(ecliptic), math.cos(ecliptic)
    )
    declination = math.asin(math.sin(obliquity) * math.sin(ecliptic))
    sidereal = (18.697374558 + 24.06570982441908 * days) % 24
    hour_angle = math.radians((sidereal * 15 + longitude) % 360) - right_ascension
    lat = math.radians(latitude)
    elevation = math.asin(
        math.sin(lat) * math.sin(declination)
        + math.cos(lat) * math.cos(declination) * math.cos(hour_angle)
    )
    azimuth = math.atan2(
        -math.sin(hour_angle),
        math.tan(declination) * math.cos(lat) - math.sin(lat) * math.cos(hour_angle),
    )
    return math.degrees(elevation), math.degrees(azimuth) % 360


def absolute_humidity(temperature: float, relative: float) -> float:
    """Return g/m³ from °C and %RH (Magnus formula)."""
    saturation = 6.112 * math.exp(17.67 * temperature / (temperature + 243.5))
    return saturation * relative * 2.1674 / (273.15 + temperature)


def slope_per_hour(samples: list[tuple[float, float]]) -> float | None:
    """Return the least-squares slope per hour, or None with too few points."""
    if len(samples) < SLOPE_MIN_POINTS:
        return None
    count = len(samples)
    mean_t = sum(t for t, _ in samples) / count
    mean_v = sum(v for _, v in samples) / count
    spread = sum((t - mean_t) ** 2 for t, _ in samples)
    if spread == 0:
        return None
    return sum((t - mean_t) * (v - mean_v) for t, v in samples) / spread * 3600


def _change_from_max(value: float | None, history: list[float | None]) -> float:
    """Return how far value is from the maximum of history (0 if unknown)."""
    known = [v for v in history if v is not None]
    return value - max(known) if value is not None and known else 0.0


class WindowDetector:
    """Detects an open window or door from the air in the room."""

    def __init__(self, profile: Profile) -> None:
        """Initialize a closed window."""
        self.profile = profile
        self.open = False
        self.opened_at: float | None = None
        self.temperature_before: float | None = None
        self.closed_at: float | None = None
        self._samples: deque[_Sample] = deque(maxlen=60)
        self._fast: deque[tuple[float, float | None]] = deque(maxlen=20)
        self._detected_at = 0.0
        self._low = 0.0
        self._low_at = 0.0
        self._fast_low: float | None = None
        self._fast_low_at = 0.0
        self._confirm = 0

    def step(self, sample: _Sample, outdoor: float | None, fast: float | None) -> None:
        """Process one tick."""
        if sample.temperature is None:
            self._confirm = 0
        elif self.open:
            self._check_closed(sample.time, sample.temperature, fast)
        else:
            self._check_open(sample, sample.temperature, outdoor, fast)
        self._samples.append(sample)
        self._fast.append((sample.time, fast))

    def _check_open(
        self,
        sample: _Sample,
        temperature: float,
        outdoor: float | None,
        fast: float | None,
    ) -> None:
        profile = self.profile
        # Never look back past the last closing, or the warm air from before it
        # would trigger again right away.
        since = max(sample.time - profile.window * 60, (self.closed_at or 0) + 1)
        recent = [
            s for s in self._samples if s.time >= since and s.temperature is not None
        ]
        if len(recent) < max(3, profile.window // 2):
            self._confirm = 0
            return

        cooled = (
            _change_from_max(temperature, [s.temperature for s in recent])
            <= -profile.temperature_drop
        )
        fresh_air = (
            _change_from_max(sample.humidity, [s.humidity for s in recent])
            <= -profile.humidity_drop
            or _change_from_max(sample.co2, [s.co2 for s in recent])
            <= -profile.co2_drop
        )
        detected = (cooled and fresh_air) or self._fast_open(
            sample, temperature, fast, since, recent
        )
        cold_outside = (
            outdoor is not None and temperature - outdoor >= MIN_DELTA_OUTDOOR
        )
        self._confirm = self._confirm + 1 if detected and cold_outside else 0
        if self._confirm < CONFIRM_OPEN:
            return

        before = max(recent, key=lambda s: (s.temperature, s.time))
        self.open = True
        self.opened_at, self.temperature_before = before.time, before.temperature
        self._detected_at = sample.time
        self._low, self._low_at = temperature, sample.time
        self._fast_low, self._fast_low_at = fast, sample.time
        self._confirm = 0

    def _fast_open(
        self,
        sample: _Sample,
        temperature: float,
        fast: float | None,
        since: float,
        recent: list[_Sample],
    ) -> bool:
        """Return True if the fast sensor dropped and the main one starts to agree."""
        start = sample.time - FAST_WINDOW * 60
        if (
            fast is None
            or _change_from_max(
                fast, [v for t, v in self._fast if t >= max(start, since)]
            )
            > -FAST_DROP
        ):
            return False
        short = [s for s in recent if s.time >= start]
        return (
            _change_from_max(temperature, [s.temperature for s in short])
            <= -FAST_TEMPERATURE_DROP
            or _change_from_max(sample.humidity, [s.humidity for s in short])
            <= -FAST_HUMIDITY_DROP
        )

    def _check_closed(
        self, time: float, temperature: float, fast: float | None
    ) -> None:
        profile = self.profile
        if temperature < self._low:
            self._low, self._low_at = temperature, time
        if fast is not None and (self._fast_low is None or fast < self._fast_low):
            self._fast_low, self._fast_low_at = fast, time

        rebound = temperature - self._low >= profile.rebound
        fast_rebound = (
            fast is not None
            and self._fast_low is not None
            and fast - self._fast_low >= FAST_RISE
        )
        # Needed where nothing heats the room back up after the airing
        last_low = max(self._low_at, self._fast_low_at)
        plateau = time - last_low >= profile.plateau * 60
        self._confirm = self._confirm + 1 if rebound or fast_rebound or plateau else 0
        if (
            self._confirm >= profile.confirm_close
            or time - self._detected_at > profile.max_open
        ):
            self.open, self.closed_at, self._confirm = False, time, 0


class WarmingDetector:
    """Detects that a room without its own thermostat is warming up."""

    def __init__(self, mode: str) -> None:
        """Initialize an idle room."""
        self.rule = HEAT_RULES[mode]
        self.uses_power = mode == HEATING_INFERRED
        self.active = False
        self._confirm_on = 0
        self._confirm_off = 0

    def step(
        self,
        sample: _Sample,
        window: WindowDetector,
        trend: list[tuple[float, float]],
        slope: float | None,
        hvac_action: str | None,
        heat_power: float | None,
    ) -> None:
        """Process one tick."""
        rule = self.rule
        temperature = sample.temperature
        power = heat_power if self.uses_power else None
        delivery = power is not None and hvac_action != "heating"
        recovering = (
            window.closed_at is not None
            and sample.time - window.closed_at < rule.recover
            and window.temperature_before is not None
            and temperature is not None
            and temperature < window.temperature_before - 0.1
        )
        if (
            window.open
            or (recovering and not delivery)
            or slope is None
            or temperature is None
            or (power is not None and power < HEAT_POWER_MIN)
        ):
            self.active, self._confirm_on, self._confirm_off = False, 0, 0
            return

        if delivery:
            turn_on = power >= DELIVERY_ON and slope >= DELIVERY_SLOPE_ON
            turn_off = power < DELIVERY_OFF or slope < DELIVERY_SLOPE_OFF
        else:
            low = min(v for _, v in trend)
            turn_on = slope >= rule.on and temperature - low >= rule.rise
            turn_off = slope <= rule.off

        if self.active:
            self._confirm_off = self._confirm_off + 1 if turn_off else 0
            if self._confirm_off >= rule.confirm_off:
                self.active, self._confirm_off = False, 0
        else:
            self._confirm_on = self._confirm_on + 1 if turn_on else 0
            if self._confirm_on >= rule.confirm_on:
                self.active, self._confirm_on = True, 0


class Engine:
    """Detection for one room."""

    def __init__(self, config: RoomConfig) -> None:
        """Initialize without any history."""
        self.config = config
        self.window = WindowDetector(config.profile)
        self.warming = (
            WarmingDetector(config.heating) if config.heating in HEAT_RULES else None
        )
        self._trend: deque[tuple[float, float | None]] = deque(maxlen=60)
        self._power: deque[float | None] = deque(maxlen=HEAT_POWER_WINDOW)
        self._good: dict[str, tuple[float | str, float]] = {}

    def step(self, time: float, latest: Mapping[str, float | str | None]) -> Result:
        """Process one tick. Missing or None inputs are unknown."""
        inputs = self._bridge_dropouts(time, latest)
        temperature = inputs.get(TEMPERATURE)
        relative = inputs.get(HUMIDITY)
        sample = _Sample(
            time,
            temperature,
            absolute_humidity(temperature, relative)
            if temperature is not None and relative is not None
            else None,
            inputs.get(CO2),
        )
        outdoor = next(
            (inputs[k] for k in sorted(inputs) if k.startswith(f"{OUTDOOR}_")), None
        )
        self.window.step(sample, outdoor, inputs.get(FAST_HUMIDITY))

        self._trend.append((time, temperature))
        trend = [
            (t, v)
            for t, v in self._trend
            if t >= time - SLOPE_WINDOW * 60 and v is not None
        ]
        slope = slope_per_hour(trend)
        hvac_action = inputs.get(HVAC_ACTION)
        heating, warming = False, WARMING_IDLE
        if self.config.heating == HEATING_THERMOSTAT:
            heating = hvac_action == "heating"
        elif self.warming:
            self._power.append(inputs.get(HEAT_POWER))
            self.warming.step(
                sample, self.window, trend, slope, hvac_action, self._mean_power()
            )
            if self.config.heating == HEATING_INFERRED:
                heating = self.warming.active
            elif self.warming.active:
                warming = WARMING_SUN if self._sunny(time, inputs) else WARMING_HOUSE

        is_open = self.window.open
        return Result(
            available=temperature is not None,
            window=is_open,
            opened_at=self.window.opened_at if is_open else None,
            temperature_before=self.window.temperature_before if is_open else None,
            heating=heating,
            warming=warming,
            slope=None if slope is None else round(slope, 3),
        )

    def _bridge_dropouts(
        self, time: float, latest: Mapping[str, float | str | None]
    ) -> dict:
        """
        Return the known inputs, bridging short dropouts with the last value.

        Sensors report on change, so the age of a value says nothing.
        """
        for role, value in latest.items():
            if value is not None:
                self._good[role] = (value, time)
        return {
            role: value
            for role, (value, at) in self._good.items()
            if time - at <= GRACE
        }

    def _mean_power(self) -> float | None:
        known = [p for p in self._power if p is not None]
        if len(known) < HEAT_POWER_MIN_POINTS:
            return None
        return sum(known) / len(known)

    def _sunny(self, time: float, inputs: Mapping[str, float]) -> bool:
        """Return True if the sun currently shines on the room's glass."""
        config = self.config
        elevation, azimuth = sun_position(time, config.latitude, config.longitude)
        return (
            elevation >= SUN_MIN_ELEVATION
            and config.azimuth_min <= azimuth <= config.azimuth_max
            and (
                inputs.get(SUN_POWER, -math.inf) >= config.sun_power_min
                or inputs.get(SUN_INTENSITY, -math.inf) >= config.sun_intensity_min
            )
        )
