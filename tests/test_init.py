"""Tests for the integration in Home Assistant."""

from datetime import timedelta

import pytest
from homeassistant.config_entries import (
    SOURCE_RECONFIGURE,
    SOURCE_USER,
    ConfigEntryState,
)
from homeassistant.core import State
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
    mock_restore_cache,
)
from pytest_homeassistant_custom_component.components.recorder.common import (
    async_wait_recording_done,
)

from custom_components.climsense import engine
from custom_components.climsense.const import DOMAIN
from custom_components.climsense.diagnostics import async_get_config_entry_diagnostics
from custom_components.climsense.room import input_value


@pytest.fixture(autouse=True)
def _integration(recorder_mock, enable_custom_integrations):
    """Provide a recorder, and load integrations from custom_components."""


ROOM = {
    "temperature": "sensor.t",
    "humidity": "sensor.h",
    "outdoor": ["sensor.out"],
    "opening": "window",
    "profile": "standard",
    "heating": "none",
}
THERMOSTAT = ROOM | {"heating": "thermostat", "thermostat": "climate.t"}
PASSIVE = {
    "sun_power_min": 500,
    "sun_intensity_min": 10,
    "azimuth_min": 0,
    "azimuth_max": 185,
}


def set_states(hass, temperature="21", humidity="45", action="idle"):
    celsius = {"unit_of_measurement": "°C"}
    hass.states.async_set("sensor.t", temperature, celsius)
    hass.states.async_set("sensor.h", humidity)
    hass.states.async_set("sensor.out", "2", celsius)
    hass.states.async_set("climate.t", "heat", {"hvac_action": action})


async def setup(hass, data, title="Living Room"):
    entry = MockConfigEntry(domain=DOMAIN, title=title, data=data)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    return entry


async def tick(hass, freezer):
    freezer.tick(timedelta(seconds=61))
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done()


async def test_flow_and_reconfigure(hass):
    set_states(hass)
    flow = hass.config_entries.flow
    result = await flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    result = await flow.async_configure(
        result["flow_id"], ROOM | {"name": "Porch", "heating": "passive"}
    )
    assert result["step_id"] == "passive"
    result = await flow.async_configure(result["flow_id"], PASSIVE)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "Porch"
    assert result["data"] == ROOM | {"heating": "passive"} | PASSIVE
    await hass.async_block_till_done(wait_background_tasks=True)
    assert hass.states.get("sensor.porch_warming").state == "idle"

    entry = result["result"]
    result = await flow.async_init(
        DOMAIN, context={"source": SOURCE_RECONFIGURE, "entry_id": entry.entry_id}
    )
    result = await flow.async_configure(
        result["flow_id"], ROOM | {"name": "Hall", "opening": "door"}
    )
    assert result["reason"] == "reconfigure_successful"
    await hass.async_block_till_done(wait_background_tasks=True)
    assert entry.title == "Hall"
    assert entry.data == ROOM | {"opening": "door"}
    # The warming sensor went away together with its setting
    unique_ids = {
        e.unique_id
        for e in er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    }
    assert unique_ids == {f"{entry.entry_id}_opening", f"{entry.entry_id}_trend"}


async def test_device_and_entities(hass):
    set_states(hass, action="heating")
    entry = await setup(hass, THERMOSTAT)
    assert hass.states.get("binary_sensor.living_room_window").state == "off"
    assert hass.states.get("binary_sensor.living_room_heating").state == "on"
    (device,) = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    assert device.name == "Living Room"
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert entry.state is ConfigEntryState.NOT_LOADED


async def test_detects_window_and_dropout(hass, freezer):
    set_states(hass)
    await setup(hass, ROOM)
    window = "binary_sensor.living_room_window"
    for _ in range(10):
        await tick(hass, freezer)
    for step in range(1, 5):
        set_states(hass, str(21 - 0.3 * step), str(45 - 2 * step))
        await tick(hass, freezer)
    state = hass.states.get(window)
    assert state.state == "on"
    assert state.attributes["temperature_before"] == 21.0
    assert "opened_at" in state.attributes

    hass.states.async_set("sensor.t", "unavailable")
    await tick(hass, freezer)
    assert hass.states.get(window).state == "on"
    freezer.tick(timedelta(minutes=31))
    await tick(hass, freezer)
    assert hass.states.get(window).state == "unavailable"


async def test_restores_until_first_result(hass):
    window = "binary_sensor.living_room_window"
    mock_restore_cache(hass, [State(window, "on", {"temperature_before": 20.5})])
    hass.set_state(type(hass.state).starting)
    set_states(hass)
    await setup(hass, ROOM)
    state = hass.states.get(window)
    assert state.state == "on"
    assert state.attributes["temperature_before"] == 20.5


async def test_replays_history(hass, freezer):
    """A window that opened before the restart is detected right away."""
    set_states(hass)
    for step in range(20):
        freezer.tick(timedelta(seconds=60))
        if step >= 15:
            drop = step - 14
            set_states(hass, str(21 - 0.3 * drop), str(45 - 2 * drop))
        await hass.async_block_till_done()
    await async_wait_recording_done(hass)
    await setup(hass, ROOM)
    assert hass.states.get("binary_sensor.living_room_window").state == "on"


async def test_diagnostics(hass):
    set_states(hass)
    entry = await setup(hass, ROOM)
    result = await async_get_config_entry_diagnostics(hass, entry)
    assert result["inputs"][engine.TEMPERATURE] == "21"
    assert result["result"]["window"] is False


def test_units():
    def value(role, state, unit):
        return input_value(
            role, State("sensor.x", state, {"unit_of_measurement": unit})
        )

    assert round(value(engine.TEMPERATURE, "68", "°F"), 3) == 20
    assert value(engine.HEAT_POWER, "1500", "W") == 1.5
    assert value(engine.HEAT_POWER, "1.5", "kW") == 1.5
    assert value(engine.SUN_POWER, "2", "kW") == 2000
    assert value(engine.CO2, "unavailable", "ppm") is None
    assert value(engine.CO2, "none", "ppm") is None
