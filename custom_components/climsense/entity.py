"""Base entity for Climate Sense."""

from __future__ import annotations

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import State, callback
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.restore_state import RestoreEntity

from .const import CONF_AREA, DOMAIN
from .engine import Result
from .room import ClimsenseConfigEntry


class ClimsenseEntity(RestoreEntity):
    """Entity that shows a detection result of a room."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_available = False

    def __init__(self, entry: ClimsenseConfigEntry, key: str) -> None:
        """Initialize the entity."""
        self._room = entry.runtime_data
        self._attr_unique_id = f"{entry.entry_id}_{key}"
        area = ar.async_get(self._room.hass).async_get_area(
            entry.data.get(CONF_AREA, "")
        )
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.entry_id)},
            name=entry.title,
            manufacturer="Climate Sense",
            model="Room",
            entry_type=DeviceEntryType.SERVICE,
            suggested_area=area.name if area else None,
        )

    async def async_added_to_hass(self) -> None:
        """Show the last state until the engine has caught up."""
        await super().async_added_to_hass()
        self.async_on_remove(self._room.async_add_listener(self._async_update))
        if self._room.result is not None:
            self._async_apply()
        elif (last := await self.async_get_last_state()) and last.state not in (
            STATE_UNAVAILABLE,
            STATE_UNKNOWN,
        ):
            self._attr_available = True
            self._restore(last)

    @callback
    def _async_update(self) -> None:
        self._async_apply()
        self.async_write_ha_state()

    @callback
    def _async_apply(self) -> None:
        result = self._room.result
        self._attr_available = result.available
        if result.available:
            self._apply(result)

    def _apply(self, result: Result) -> None:
        """Take over a detection result."""
        raise NotImplementedError

    def _restore(self, last: State) -> None:
        """Take over the state from before a restart."""
        raise NotImplementedError


@callback
def async_remove_stale(
    entry: ClimsenseConfigEntry, domain: str, entities: list[ClimsenseEntity]
) -> None:
    """Remove entities that the room no longer has after a reconfiguration."""
    registry = er.async_get(entry.runtime_data.hass)
    current = {entity.unique_id for entity in entities}
    for known in er.async_entries_for_config_entry(registry, entry.entry_id):
        if known.domain == domain and known.unique_id not in current:
            registry.async_remove(known.entity_id)
