"""The dashboard card and the data it needs."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.components.frontend import add_extra_js_url, remove_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.sensor import SensorDeviceClass
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.loader import async_get_integration

from .const import CONF_CO2, CONF_HUMIDITY, CONF_TEMPERATURE, DOMAIN
from .room import ClimsenseConfigEntry

STATIC_URL = f"/{DOMAIN}"

# Shown in this order, between CO2 and the overall rating
_AIR_CLASSES = (
    SensorDeviceClass.PM25,
    SensorDeviceClass.PM10,
    SensorDeviceClass.PM1,
    SensorDeviceClass.VOLATILE_ORGANIC_COMPOUNDS,
    SensorDeviceClass.VOLATILE_ORGANIC_COMPOUNDS_PARTS,
    SensorDeviceClass.NITROGEN_DIOXIDE,
    SensorDeviceClass.OZONE,
    SensorDeviceClass.RADON,
    SensorDeviceClass.AQI,
)


async def async_register(hass: HomeAssistant) -> None:
    """Serve the card and its data."""
    await hass.http.async_register_static_paths(
        [StaticPathConfig(STATIC_URL, str(Path(__file__).parent / "www"), False)]
    )
    websocket_api.async_register_command(hass, websocket_rooms)


async def _async_card_url(hass: HomeAssistant) -> str:
    # The version makes browsers load the new file after an update
    integration = await async_get_integration(hass, DOMAIN)
    return f"{STATIC_URL}/climsense-card.js?v={integration.version}"


async def async_add_card(hass: HomeAssistant) -> None:
    """Load the card in the frontend."""
    add_extra_js_url(hass, await _async_card_url(hass))


async def async_remove_card(hass: HomeAssistant, entry: ClimsenseConfigEntry) -> None:
    """Stop loading the card when the last room unloads."""
    if not any(
        other.state is ConfigEntryState.LOADED and other.entry_id != entry.entry_id
        for other in hass.config_entries.async_entries(DOMAIN)
    ):
        remove_extra_js_url(hass, await _async_card_url(hass))


@callback
def _async_air_sensors(
    entities: er.EntityRegistry, entry: ClimsenseConfigEntry
) -> dict[str, str]:
    """Return the air quality sensors on the devices that measure the room."""
    found: dict[str, str] = {}
    for key in (CONF_TEMPERATURE, CONF_HUMIDITY, CONF_CO2):
        source = entities.async_get(entry.data.get(key, ""))
        if source is None or source.device_id is None:
            continue
        for entity in er.async_entries_for_device(entities, source.device_id):
            if (
                entity.domain != Platform.SENSOR
                or entity.hidden
                or entity.entity_category
            ):
                continue
            kind = entity.device_class or entity.original_device_class
            if kind in _AIR_CLASSES:
                found.setdefault(kind, entity.entity_id)
            elif {"good", "poor"} <= set(
                (entity.capabilities or {}).get("options", ())
            ):
                found.setdefault("rating", entity.entity_id)
    if entry.data.get(CONF_CO2):
        found[CONF_CO2] = entry.data[CONF_CO2]
    order = (CONF_CO2, *_AIR_CLASSES, "rating")
    return {key: found[key] for key in order if key in found}


@callback
@websocket_api.websocket_command({vol.Required("type"): "climsense/rooms"})
def websocket_rooms(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """List the rooms with the entities that the card shows."""
    devices = dr.async_get(hass)
    entities = er.async_get(hass)
    rooms = []
    for entry in hass.config_entries.async_entries(DOMAIN):
        device = next(
            iter(dr.async_entries_for_config_entry(devices, entry.entry_id)), None
        )
        if device is None:
            continue
        rooms.append(
            {
                "device_id": device.id,
                "name": device.name_by_user or device.name,
                # Keys are the last part of the unique ID: opening, heating, ...
                "entities": {
                    entity.unique_id.removeprefix(f"{entry.entry_id}_"): (
                        entity.entity_id
                    )
                    for entity in er.async_entries_for_config_entry(
                        entities, entry.entry_id
                    )
                    if not entity.disabled
                },
                "sensors": {
                    key: entry.data[key] for key in (CONF_TEMPERATURE, CONF_HUMIDITY)
                },
                "air": _async_air_sensors(entities, entry),
            }
        )
    rooms.sort(key=lambda room: room["name"].casefold())
    connection.send_result(msg["id"], rooms)
