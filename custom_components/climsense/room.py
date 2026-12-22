"""Feeds the detection engine of a room with Home Assistant states."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from datetime import datetime, timedelta
from typing import Any

from homeassistant.components.climate import ATTR_HVAC_ACTION
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import (
    ATTR_UNIT_OF_MEASUREMENT,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
    UnitOfPower,
    UnitOfTemperature,
)
from homeassistant.core import HomeAssistant, State, callback
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.start import async_at_started
from homeassistant.util import dt as dt_util
from homeassistant.util.unit_conversion import PowerConverter, TemperatureConverter

from . import engine
from .const import (
    CONF_AZIMUTH_MAX,
    CONF_AZIMUTH_MIN,
    CONF_CO2,
    CONF_FAST_HUMIDITY,
    CONF_HEAT_POWER,
    CONF_HEATING,
    CONF_HUMIDITY,
    CONF_OUTDOOR,
    CONF_PROFILE,
    CONF_SUN_INTENSITY,
    CONF_SUN_INTENSITY_MIN,
    CONF_SUN_POWER,
    CONF_SUN_POWER_MIN,
    CONF_TEMPERATURE,
    CONF_THERMOSTAT,
    LOGGER,
    WARMUP,
)

type ClimsenseConfigEntry = ConfigEntry[ClimsenseRoom]

_ROLES = {
    CONF_TEMPERATURE: engine.TEMPERATURE,
    CONF_HUMIDITY: engine.HUMIDITY,
    CONF_CO2: engine.CO2,
    CONF_FAST_HUMIDITY: engine.FAST_HUMIDITY,
    CONF_THERMOSTAT: engine.HVAC_ACTION,
    CONF_HEAT_POWER: engine.HEAT_POWER,
    CONF_SUN_POWER: engine.SUN_POWER,
    CONF_SUN_INTENSITY: engine.SUN_INTENSITY,
}


def room_config(hass: HomeAssistant, data: Mapping[str, Any]) -> engine.RoomConfig:
    """Return the engine settings for config entry data."""
    limits = {
        key: data[key]
        for key in (
            CONF_SUN_POWER_MIN,
            CONF_SUN_INTENSITY_MIN,
            CONF_AZIMUTH_MIN,
            CONF_AZIMUTH_MAX,
        )
        if key in data
    }
    return engine.RoomConfig(
        profile=engine.PROFILES[data[CONF_PROFILE]],
        heating=data[CONF_HEATING],
        latitude=hass.config.latitude,
        longitude=hass.config.longitude,
        **limits,
    )


def room_inputs(data: Mapping[str, Any]) -> dict[str, str]:
    """Return the entity ID for each engine input."""
    inputs = {role: data[conf] for conf, role in _ROLES.items() if data.get(conf)}
    for index, entity_id in enumerate(data[CONF_OUTDOOR]):
        inputs[f"{engine.OUTDOOR}_{index:03}"] = entity_id
    return inputs


def input_value(role: str, state: State) -> float | str | None:
    """Convert a state to the value and unit the engine expects."""
    if state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
        return None
    if role == engine.HVAC_ACTION:
        return state.attributes.get(ATTR_HVAC_ACTION)
    try:
        value = float(state.state)
    except ValueError:
        return None
    unit = state.attributes.get(ATTR_UNIT_OF_MEASUREMENT)
    if role == engine.TEMPERATURE or role.startswith(engine.OUTDOOR):
        if unit in TemperatureConverter.VALID_UNITS:
            return TemperatureConverter.convert(value, unit, UnitOfTemperature.CELSIUS)
    elif role in (engine.HEAT_POWER, engine.SUN_POWER):
        target = (
            UnitOfPower.KILO_WATT if role == engine.HEAT_POWER else UnitOfPower.WATT
        )
        if unit in PowerConverter.VALID_UNITS:
            return PowerConverter.convert(value, unit, target)
    return value


class ClimsenseRoom:
    """Runs the detection for one config entry."""

    def __init__(self, hass: HomeAssistant, entry: ClimsenseConfigEntry) -> None:
        """Initialize the room."""
        self.hass = hass
        self.entry = entry
        self.inputs = room_inputs(entry.data)
        self.engine = engine.Engine(room_config(hass, entry.data))
        self.result: engine.Result | None = None
        self._latest: dict[str, float | str | None] = {}
        self._listeners: list[Callable[[], None]] = []

    @callback
    def async_start(self) -> None:
        """Start once Home Assistant and with it the source sensors are up."""

        async def _start(_hass: HomeAssistant) -> None:
            self.entry.async_create_background_task(
                self.hass, self._async_run(), f"climsense {self.entry.title}"
            )

        self.entry.async_on_unload(async_at_started(self.hass, _start))

    async def _async_run(self) -> None:
        """Replay recent history, then tick once a minute."""
        try:
            await self._async_warm_up()
        except Exception:
            LOGGER.warning(
                "%s: could not replay history, starting without it",
                self.entry.title,
                exc_info=True,
            )
        self._async_tick(dt_util.utcnow())
        self.entry.async_on_unload(
            async_track_time_interval(
                self.hass, self._async_tick, timedelta(seconds=engine.TICK)
            )
        )

    async def _async_warm_up(self) -> None:
        if "recorder" not in self.hass.config.components:
            return
        from homeassistant.components.recorder import (  # noqa: PLC0415
            get_instance,
            history,
        )

        now = dt_util.utcnow()
        start = now - WARMUP
        entity_ids = sorted(set(self.inputs.values()))
        states = await get_instance(self.hass).async_add_executor_job(
            lambda: history.get_significant_states(
                self.hass,
                start,
                now,
                entity_ids=entity_ids,
                include_start_time_state=True,
                significant_changes_only=False,
            )
        )
        changes = sorted(
            (
                (max(state.last_updated, start).timestamp(), role, state)
                for role, entity_id in self.inputs.items()
                for state in states.get(entity_id, [])
            ),
            key=lambda change: change[0],
        )
        index = 0
        time = start.timestamp()
        while time <= now.timestamp() - engine.TICK:
            while index < len(changes) and changes[index][0] <= time:
                self._read(changes[index][1], changes[index][2])
                index += 1
            self.result = self.engine.step(time, self._latest)
            time += engine.TICK

    def _read(self, role: str, state: State | None) -> None:
        """Take over a new input value."""
        # Some sensors are unknown after a restart until they report again. That is
        # no new information, so keep the last value.
        if state is not None and state.state != STATE_UNKNOWN:
            self._latest[role] = input_value(role, state)

    @callback
    def _async_tick(self, now: datetime) -> None:
        for role, entity_id in self.inputs.items():
            self._read(role, self.hass.states.get(entity_id))
        self.result = self.engine.step(now.timestamp(), self._latest)
        for listener in list(self._listeners):
            listener()

    @callback
    def async_add_listener(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Call listener after every tick until the returned function is called."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)
