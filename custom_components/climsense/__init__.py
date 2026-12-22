"""Climate Sense: detects open windows and heating from room climate sensors."""

from __future__ import annotations

from homeassistant.const import Platform
from homeassistant.core import HomeAssistant

from .room import ClimsenseConfigEntry, ClimsenseRoom

PLATFORMS = [Platform.BINARY_SENSOR, Platform.SENSOR]


async def async_setup_entry(hass: HomeAssistant, entry: ClimsenseConfigEntry) -> bool:
    """Set up a room."""
    entry.runtime_data = ClimsenseRoom(hass, entry)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.runtime_data.async_start()
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ClimsenseConfigEntry) -> bool:
    """Unload a room."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
