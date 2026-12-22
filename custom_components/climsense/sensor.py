"""Warming source and temperature trend sensors."""

from __future__ import annotations

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.const import EntityCategory, Platform
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import CONF_HEATING
from .engine import (
    HEATING_PASSIVE,
    WARMING_HOUSE,
    WARMING_IDLE,
    WARMING_SUN,
    Result,
)
from .entity import ClimsenseEntity, async_remove_stale
from .room import ClimsenseConfigEntry


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ClimsenseConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the sensors of a room."""
    entities: list[ClimsenseEntity] = [TrendSensor(entry)]
    if entry.data[CONF_HEATING] == HEATING_PASSIVE:
        entities.append(WarmingSensor(entry))
    async_remove_stale(entry, Platform.SENSOR, entities)
    async_add_entities(entities)


class WarmingSensor(ClimsenseEntity, SensorEntity):
    """Shows what warms an unheated room."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = [WARMING_HOUSE, WARMING_SUN, WARMING_IDLE]  # noqa: RUF012
    _attr_translation_key = "warming"

    def __init__(self, entry: ClimsenseConfigEntry) -> None:
        """Initialize the sensor."""
        super().__init__(entry, "warming")

    def _apply(self, result: Result) -> None:
        self._attr_native_value = result.warming

    def _restore(self, last: State) -> None:
        if last.state in self._attr_options:
            self._attr_native_value = last.state


class TrendSensor(ClimsenseEntity, SensorEntity):
    """Shows how fast the room temperature changes, for checking the detection."""

    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_entity_registry_enabled_default = False
    _attr_native_unit_of_measurement = "°C/h"
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_suggested_display_precision = 2
    _attr_translation_key = "trend"

    def __init__(self, entry: ClimsenseConfigEntry) -> None:
        """Initialize the sensor."""
        super().__init__(entry, "trend")

    def _apply(self, result: Result) -> None:
        self._attr_native_value = result.slope

    def _restore(self, last: State) -> None:
        """Start empty, an old trend is meaningless."""
