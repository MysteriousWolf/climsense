"""Diagnostics for Climate Sense."""

from __future__ import annotations

from dataclasses import asdict
from typing import Any

from homeassistant.core import HomeAssistant

from .room import ClimsenseConfigEntry


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: ClimsenseConfigEntry
) -> dict[str, Any]:
    """Return the room's settings, current inputs and result, without location."""
    room = entry.runtime_data
    states = {role: hass.states.get(eid) for role, eid in room.inputs.items()}
    return {
        "config": dict(entry.data),
        "inputs": {role: state and state.state for role, state in states.items()},
        "result": room.result and asdict(room.result),
    }
