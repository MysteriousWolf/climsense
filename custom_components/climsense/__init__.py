"""Climate Sense: detects open windows and heating from room climate sensors."""

from __future__ import annotations

from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN
from .frontend import async_add_card, async_register, async_remove_card
from .room import ClimsenseConfigEntry, ClimsenseRoom

PLATFORMS = [Platform.BINARY_SENSOR, Platform.SENSOR]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up what all rooms share: the dashboard card."""
    await async_register(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ClimsenseConfigEntry) -> bool:
    """Set up a room."""
    entry.runtime_data = ClimsenseRoom(hass, entry)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.runtime_data.async_start()
    await async_add_card(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ClimsenseConfigEntry) -> bool:
    """Unload a room."""
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        await async_remove_card(hass, entry)
    return unloaded
