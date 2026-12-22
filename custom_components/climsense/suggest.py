"""Suggests the sensors of a room from its area."""

from __future__ import annotations

from collections import defaultdict

from homeassistant.components.sensor import SensorDeviceClass
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from .const import CONF_CO2, CONF_HUMIDITY, CONF_TEMPERATURE, CONF_THERMOSTAT, DOMAIN

_KEYS = {
    SensorDeviceClass.TEMPERATURE: CONF_TEMPERATURE,
    SensorDeviceClass.HUMIDITY: CONF_HUMIDITY,
    SensorDeviceClass.CO2: CONF_CO2,
}


@callback
def async_suggest(hass: HomeAssistant, area_id: str) -> dict[str, str]:
    """Return the entity to suggest for each setting that the area has one for."""
    registry = er.async_get(hass)
    entities = er.async_entries_for_area(registry, area_id)
    for device in dr.async_entries_for_area(dr.async_get(hass), area_id):
        entities += [
            entity
            for entity in er.async_entries_for_device(registry, device.id)
            if entity.area_id is None
        ]
    by_device: dict[str | None, dict[str, str]] = defaultdict(dict)
    for entity in sorted(entities, key=lambda entity: entity.entity_id):
        if entity.hidden or entity.entity_category or entity.platform == DOMAIN:
            continue
        if entity.domain == Platform.CLIMATE:
            key = CONF_THERMOSTAT
        elif entity.domain == Platform.SENSOR:
            key = _KEYS.get(entity.device_class or entity.original_device_class)
        else:
            continue
        if key:
            by_device[entity.device_id].setdefault(key, entity.entity_id)
    # Temperature and humidity should come from the same spot, so start with the
    # device that measures the most and fill the gaps from the others
    suggestions: dict[str, str] = {}
    for found in sorted(
        by_device.values(),
        key=lambda found: (
            CONF_TEMPERATURE in found and CONF_HUMIDITY in found,
            len(found),
        ),
        reverse=True,
    ):
        suggestions = found | suggestions
    return suggestions
