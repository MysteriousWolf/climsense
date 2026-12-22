"""Window or door and heating binary sensors."""

from __future__ import annotations

from datetime import UTC, datetime

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.const import STATE_ON, Platform
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import CONF_HEATING, CONF_OPENING
from .engine import HEATING_INFERRED, HEATING_THERMOSTAT, Result
from .entity import ClimsenseEntity, async_remove_stale
from .room import ClimsenseConfigEntry

ATTR_OPENED_AT = "opened_at"
ATTR_TEMPERATURE_BEFORE = "temperature_before"


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ClimsenseConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the binary sensors of a room."""
    entities: list[ClimsenseEntity] = [OpeningSensor(entry)]
    if entry.data[CONF_HEATING] in (HEATING_THERMOSTAT, HEATING_INFERRED):
        entities.append(HeatingSensor(entry))
    async_remove_stale(entry, Platform.BINARY_SENSOR, entities)
    async_add_entities(entities)


class OpeningSensor(ClimsenseEntity, BinarySensorEntity):
    """Shows whether a window or door is open. Named after its device class."""

    def __init__(self, entry: ClimsenseConfigEntry) -> None:
        """Initialize the sensor."""
        super().__init__(entry, "opening")
        self._attr_device_class = BinarySensorDeviceClass(entry.data[CONF_OPENING])

    def _apply(self, result: Result) -> None:
        self._attr_is_on = result.window
        self._attr_extra_state_attributes = (
            {
                ATTR_OPENED_AT: datetime.fromtimestamp(result.opened_at, UTC).isoformat(
                    timespec="seconds"
                ),
                ATTR_TEMPERATURE_BEFORE: result.temperature_before,
            }
            if result.window
            else {}
        )

    def _restore(self, last: State) -> None:
        self._attr_is_on = last.state == STATE_ON
        self._attr_extra_state_attributes = {
            key: last.attributes[key]
            for key in (ATTR_OPENED_AT, ATTR_TEMPERATURE_BEFORE)
            if key in last.attributes
        }


class HeatingSensor(ClimsenseEntity, BinarySensorEntity):
    """Shows whether the room is being heated."""

    _attr_device_class = BinarySensorDeviceClass.HEAT
    _attr_translation_key = "heating"

    def __init__(self, entry: ClimsenseConfigEntry) -> None:
        """Initialize the sensor."""
        super().__init__(entry, "heating")

    def _apply(self, result: Result) -> None:
        self._attr_is_on = result.heating

    def _restore(self, last: State) -> None:
        self._attr_is_on = last.state == STATE_ON
