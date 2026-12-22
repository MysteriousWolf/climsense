"""Scenario tests for the detection engine."""

import calendar
import math
import random

import pytest

from custom_components.climsense import engine as e

LAT, LON = 46.05, 14.51  # Ljubljana
START = 1_700_000_000
OUT = f"{e.OUTDOOR}_000"

ROOMS = {
    "standard": e.RoomConfig(e.PROFILES["standard"], e.HEATING_THERMOSTAT),
    "sensitive": e.RoomConfig(e.PROFILES["sensitive"], e.HEATING_INFERRED),
    "buffer": e.RoomConfig(
        e.PROFILES["buffer"], e.HEATING_PASSIVE, LAT, LON, azimuth_max=185
    ),
}


def run(minutes, scenario, room="standard", start=START):
    """Feed scenario(minute) overrides to an engine and return all results."""
    engine = e.Engine(ROOMS[room])
    results = []
    for minute in range(minutes):
        inputs = {
            e.TEMPERATURE: 21.0,
            e.HUMIDITY: 45.0,
            e.CO2: 900.0 if room == "sensitive" else None,
            OUT: 2.0,
            e.HVAC_ACTION: "idle",
            e.HEAT_POWER: 1.0,
        } | scenario(minute)
        results.append(engine.step(start + minute * e.TICK, inputs))
    return results


def open_minutes(results):
    return [i for i, r in enumerate(results) if r.window]


def blocks(values):
    """Count how often a list of booleans turns on."""
    return sum(b and not a for a, b in zip([False, *values], values, strict=False))


def airing(minute, drop=0.25):
    """Window open from minute 60 to 70, followed by an exponential recovery."""
    if minute < 60:
        return {}
    if minute < 70:
        k = minute - 59
        return {e.TEMPERATURE: round(21 - drop * k, 2), e.HUMIDITY: 45 - 1.5 * k}
    k = minute - 70
    return {
        e.TEMPERATURE: round(21 - drop * 10 * math.exp(-k / 15), 2),
        e.HUMIDITY: 45 - 15 * math.exp(-k / 40),
    }


@pytest.mark.parametrize(
    ("room", "drop"), [("standard", 0.25), ("sensitive", 0.25), ("buffer", 0.4)]
)
def test_airing(room, drop):
    results = run(180, lambda m: airing(m, drop), room)
    minutes = open_minutes(results)
    assert blocks([r.window for r in results]) == 1
    assert minutes[0] <= 66
    assert minutes[-1] <= 82
    first = results[minutes[0]]
    assert first.temperature_before == 21.0
    assert first.opened_at <= START + minutes[0] * e.TICK


def cooling_only(minute):
    return {e.TEMPERATURE: round(21 - 0.05 * min(max(minute - 60, 0), 20), 2)}


def mild_weather(minute):
    return airing(minute) | {OUT: 19.0}


def heating_cycle(minute):
    return {e.TEMPERATURE: round(21 + 0.3 * math.sin(minute / 120 * 2 * math.pi), 2)}


def fast_drop_alone(minute):
    return {e.FAST_HUMIDITY: 33.0 if minute < 60 else 28.0}


@pytest.mark.parametrize(
    "scenario", [cooling_only, mild_weather, heating_cycle, fast_drop_alone]
)
def test_not_a_window(scenario):
    assert not open_minutes(run(600, scenario))


def test_noise_in_buffer_room():
    rng = random.Random(1)
    results = run(
        600,
        lambda _: {
            e.TEMPERATURE: rng.choice([14.0, 14.2]),
            e.HUMIDITY: rng.choice([60, 61]),
        },
        "buffer",
    )
    assert not open_minutes(results)
    assert {r.warming for r in results} == {e.WARMING_IDLE}


def test_long_opening_is_capped():
    def scenario(minute):
        if minute < 60:
            return {}
        k = minute - 59
        return {
            e.TEMPERATURE: round(21 - 3 * (1 - math.exp(-k / 20)) - 0.005 * k, 2),
            e.HUMIDITY: 45 - 8 * (1 - math.exp(-k / 10)),
        }

    results = run(180, scenario)
    assert blocks([r.window for r in results]) == 1
    assert 38 <= len(open_minutes(results)) <= 42


def test_closes_without_rebound():
    def scenario(minute):
        k = min(max(minute - 59, 0), 10)
        return {e.TEMPERATURE: round(21 - 0.06 * k, 2), e.HUMIDITY: 45 - 1.5 * k}

    minutes = open_minutes(run(200, scenario))
    assert minutes
    assert minutes[-1] <= 85


def test_co2_confirms_fresh_air():
    def scenario(minute):
        k = min(max(minute - 59, 0), 10)
        return {e.CO2: 900 - 60 * k, e.TEMPERATURE: round(20 - 0.05 * k, 2)}

    assert blocks([r.window for r in run(150, scenario, "sensitive")]) == 1


def test_fast_humidity_sensor():
    def scenario(minute):
        k = min(max(minute - 59, 0), 6)
        if minute < 66:
            return {
                e.FAST_HUMIDITY: 33.0 - min(k * 2, 6),
                e.TEMPERATURE: round(21 - 0.04 * k, 2),
                e.HUMIDITY: 45 - 0.5 * k,
            }
        k = minute - 66
        return {
            e.FAST_HUMIDITY: min(27.0 + k, 33.0),
            e.TEMPERATURE: round(20.76 + 0.02 * k, 2),
            e.HUMIDITY: 42,
        }

    minutes = open_minutes(run(150, scenario))
    assert minutes[0] <= 63
    assert minutes[-1] <= 70


def test_dropout_during_airing():
    def scenario(minute):
        if 64 <= minute < 80:
            return {e.TEMPERATURE: None, e.HUMIDITY: None}
        return airing(minute)

    assert blocks([r.window for r in run(200, scenario)]) <= 1


def test_short_dropout_is_bridged_and_long_one_is_not():
    results = run(
        200,
        lambda m: (
            {e.TEMPERATURE: None, e.HVAC_ACTION: None}
            if m >= 100
            else {e.HVAC_ACTION: "heating"}
        ),
    )
    assert all(r.heating and r.available for r in results[:130])
    assert not results[-1].available
    assert not results[-1].heating


def test_thermostat():
    results = run(30, lambda m: {e.HVAC_ACTION: "heating" if m >= 10 else "idle"})
    assert not results[5].heating
    assert results[20].heating


@pytest.mark.parametrize(
    ("rate", "inputs", "expected"),
    [
        (0.4, {e.HVAC_ACTION: "heating"}, True),  # own warming, another zone heats
        (0.0, {e.HVAC_ACTION: "heating"}, False),  # the other zone takes the heat
        (0.4, {e.HEAT_POWER: 0.0}, False),  # heat source is off
        (-0.3, {}, False),  # cooling although the source is on
        (0.0, {}, True),  # source delivers and holds the temperature
        (0.4, {e.HEAT_POWER: None}, True),  # no power sensor
        (0.0, {e.HEAT_POWER: None}, False),
    ],
)
def test_inferred_heating(rate, inputs, expected):
    results = run(
        300,
        lambda m: {e.TEMPERATURE: round(20 + rate * m / 60, 2)} | inputs,
        "sensitive",
    )
    assert any(r.heating for r in results[60:]) is expected


def test_pulsing_heat_pump_is_one_block():
    results = run(
        300,
        lambda m: {e.TEMPERATURE: 20.0, e.HEAT_POWER: 1.2 if m % 40 < 15 else 0.0},
        "sensitive",
    )
    assert blocks([r.heating for r in results]) == 1
    assert results[-1].heating


@pytest.mark.parametrize(
    ("hour", "inputs", "expected"),
    [
        (8, {e.SUN_POWER: 4000.0}, e.WARMING_SUN),
        (8, {e.SUN_INTENSITY: 40.0}, e.WARMING_SUN),
        (8, {e.SUN_POWER: 100.0}, e.WARMING_HOUSE),  # overcast
        (8, {}, e.WARMING_HOUSE),
        (13, {e.SUN_POWER: 4000.0}, e.WARMING_HOUSE),  # sun is past the glass
        (19, {e.SUN_POWER: 0.0}, e.WARMING_HOUSE),
    ],
)
def test_warming_source(hour, inputs, expected):
    results = run(
        120,
        lambda m: {e.TEMPERATURE: round(12 + 1.5 * m / 60, 1)} | inputs,
        "buffer",
        calendar.timegm((2026, 11, 20, hour, 0, 0)),
    )
    assert {r.warming for r in results[40:]} == {expected}
    assert not any(r.heating for r in results)


def test_sun_position():
    noon = calendar.timegm((2026, 11, 20, 11, 0, 0))
    elevation, azimuth = e.sun_position(noon, LAT, LON)
    assert 20 < elevation < 28
    assert 170 < azimuth < 190


def test_no_inputs():
    result = e.Engine(e.RoomConfig()).step(START, {})
    assert not result.available
    assert not result.window
