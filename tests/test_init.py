"""Tests for the integration in Home Assistant."""

from datetime import timedelta

import pytest
from homeassistant.config_entries import (
    SOURCE_RECONFIGURE,
    SOURCE_USER,
    ConfigEntryState,
)
from homeassistant.const import EntityCategory
from homeassistant.core import State
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import area_registry as ar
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


SENSORS = {key: ROOM[key] for key in ("temperature", "humidity", "outdoor")}
DETECTION = {key: ROOM[key] for key in ("opening", "profile", "heating")}


async def run_flow(hass, context, *steps):
    flow = hass.config_entries.flow
    result = await flow.async_init(DOMAIN, context=context)
    for step in steps:
        result = await flow.async_configure(result["flow_id"], step)
    await hass.async_block_till_done(wait_background_tasks=True)
    return result


def suggested(result):
    return {
        str(key): key.description["suggested_value"]
        for key in result["data_schema"].schema
        if key.description and "suggested_value" in key.description
    }


async def test_flow_and_reconfigure(hass):
    set_states(hass)
    user = {"source": SOURCE_USER}
    result = await run_flow(
        hass,
        user,
        SENSORS | {"name": "Porch", "more": {"fast_humidity": "sensor.h2"}},
        DETECTION | {"heating": "passive"},
    )
    assert result["step_id"] == "passive"
    result = await hass.config_entries.flow.async_configure(result["flow_id"], PASSIVE)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "Porch"
    expected = ROOM | {"heating": "passive", "fast_humidity": "sensor.h2"} | PASSIVE
    assert result["data"] == expected
    await hass.async_block_till_done(wait_background_tasks=True)
    assert hass.states.get("sensor.porch_warming").state == "idle"

    entry = result["result"]
    context = {"source": SOURCE_RECONFIGURE, "entry_id": entry.entry_id}
    result = await run_flow(hass, context)
    assert suggested(result)["name"] == "Porch"
    more = suggested_section(result, "more")
    assert more == {"fast_humidity": "sensor.h2"}
    hass.config_entries.flow.async_abort(result["flow_id"])

    result = await run_flow(
        hass,
        context,
        SENSORS | {"name": "Hall", "more": {}},
        DETECTION | {"opening": "door"},
    )
    assert result["reason"] == "reconfigure_successful"
    assert entry.title == "Hall"
    assert entry.data == ROOM | {"opening": "door"}
    # The warming sensor went away together with its setting
    unique_ids = {
        e.unique_id
        for e in er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    }
    assert unique_ids == {f"{entry.entry_id}_opening", f"{entry.entry_id}_trend"}

    # A new room starts with the outdoor sensors of the previous one
    assert suggested(await run_flow(hass, user)) == {"outdoor": ["sensor.out"]}


def suggested_section(result, name):
    return suggested({"data_schema": result["data_schema"].schema[name].schema})


async def test_flow_suggests_sensors_of_area(hass):
    area = ar.async_get(hass).async_create("Bedroom")
    other = MockConfigEntry(domain="other")
    other.add_to_hass(hass)
    entities = er.async_get(hass)

    def add(device, domain, name, device_class=None, **kwargs):
        device = dr.async_get(hass).async_get_or_create(
            config_entry_id=other.entry_id, identifiers={("other", device)}
        )
        dr.async_get(hass).async_update_device(device.id, area_id=area.id)
        entities.async_get_or_create(
            domain,
            "other",
            name,
            suggested_object_id=name,
            device_id=device.id,
            original_device_class=device_class,
            **kwargs,
        )

    add("plug", "sensor", "a_plug_temperature", "temperature")
    add(
        "plug",
        "sensor",
        "a_chip",
        "humidity",
        entity_category=EntityCategory.DIAGNOSTIC,
    )
    add("air", "sensor", "air_temperature", "temperature")
    add("air", "sensor", "air_humidity", "humidity")
    add("air", "sensor", "air_co2", "carbon_dioxide")
    add("trv", "climate", "radiator")

    context = {"source": SOURCE_USER}
    result = await run_flow(hass, context)
    assert result["step_id"] == "user"
    result = await run_flow(hass, context, {"area": area.id})
    assert suggested(result) == {
        "name": "Bedroom",
        "temperature": "sensor.air_temperature",
        "humidity": "sensor.air_humidity",
        "co2": "sensor.air_co2",
    }
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], SENSORS | {"name": "Bedroom", "more": {}}
    )
    assert suggested(result) == {"heating": "thermostat"}
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], DETECTION | {"heating": "thermostat"}
    )
    assert suggested(result) == {"thermostat": "climate.radiator"}
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {"thermostat": "climate.radiator"}
    )
    await hass.async_block_till_done(wait_background_tasks=True)
    entry = result["result"]
    (device,) = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    assert device.area_id == area.id


@pytest.mark.parametrize(
    ("change", "more", "errors"),
    [
        ({"outdoor": []}, {}, {"outdoor": "outdoor_missing"}),
        ({"outdoor": ["sensor.t2"]}, {}, {"outdoor": "outdoor_is_room"}),
        ({}, {"fast_humidity": "sensor.h"}, {"base": "fast_humidity_same"}),
        ({"temperature": "sensor.t"}, {}, {"temperature": "already_used"}),
    ],
)
async def test_flow_errors(hass, change, more, errors):
    set_states(hass)
    await setup(hass, ROOM)
    sensors = SENSORS | {"temperature": "sensor.t2", "name": "Room"} | change
    result = await run_flow(hass, {"source": SOURCE_USER}, sensors | {"more": more})
    assert result["step_id"] == "sensors"
    assert result["errors"] == errors


async def test_card(hass, hass_ws_client, hass_client_no_auth):
    set_states(hass)
    entry = await setup(hass, ROOM | {"co2": "sensor.c"})
    second = await setup(hass, THERMOSTAT | {"temperature": "sensor.t2"}, "Attic")

    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "climsense/rooms"})
    attic, living_room = (await client.receive_json())["result"]
    assert attic["name"] == "Attic"
    assert attic["entities"] == {
        "opening": "binary_sensor.attic_window",
        "heating": "binary_sensor.attic_heating",
    }
    assert living_room["entities"] == {"opening": "binary_sensor.living_room_window"}
    assert living_room["sensors"] == {
        "temperature": "sensor.t",
        "humidity": "sensor.h",
    }
    assert living_room["air"] == {"co2": "sensor.c"}
    assert attic["air"] == {}

    urls = hass.data["frontend_extra_module_url"].urls
    (url,) = (url for url in urls if "climsense" in url)
    response = await (await hass_client_no_auth()).get(url)
    assert response.status == 200
    assert "climsense-card" in await response.text()
    # The card stays until the last room is gone
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert url in hass.data["frontend_extra_module_url"].urls
    assert await hass.config_entries.async_unload(second.entry_id)
    assert url not in hass.data["frontend_extra_module_url"].urls


async def test_device_and_entities(hass):
    set_states(hass, action="heating")
    entry = await setup(hass, THERMOSTAT)
    assert hass.states.get("binary_sensor.living_room_window").state == "off"
    assert hass.states.get("binary_sensor.living_room_heating").state == "on"
    (device,) = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    assert device.name == "Living Room"
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert entry.state is ConfigEntryState.NOT_LOADED


async def test_card_finds_air_quality_sensors(hass, hass_ws_client):
    other = MockConfigEntry(domain="other")
    other.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=other.entry_id, identifiers={("other", "air")}
    )
    for name, device_class, extra in (
        ("t", "temperature", {}),
        ("pm10", "pm10", {}),
        ("pm25", "pm25", {}),
        ("rating", "enum", {"capabilities": {"options": ["good", "fair", "poor"]}}),
        ("mode", "enum", {"capabilities": {"options": ["on", "off"]}}),
        ("raw", "ozone", {"entity_category": EntityCategory.DIAGNOSTIC}),
    ):
        er.async_get(hass).async_get_or_create(
            "sensor",
            "other",
            name,
            suggested_object_id=name,
            device_id=device.id,
            original_device_class=device_class,
            **extra,
        )
    set_states(hass)
    await setup(hass, ROOM | {"co2": "sensor.c"})
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "climsense/rooms"})
    (room,) = (await client.receive_json())["result"]
    assert list(room["air"].items()) == [
        ("co2", "sensor.c"),
        ("pm25", "sensor.pm25"),
        ("pm10", "sensor.pm10"),
        ("rating", "sensor.rating"),
    ]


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
