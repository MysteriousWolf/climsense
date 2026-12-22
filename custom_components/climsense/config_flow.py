"""Config flow for Climate Sense."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components.sensor import SensorDeviceClass
from homeassistant.config_entries import (
    SOURCE_RECONFIGURE,
    ConfigFlow,
    ConfigFlowResult,
)
from homeassistant.const import CONF_NAME, DEGREE, PERCENTAGE, Platform, UnitOfPower
from homeassistant.helpers import selector

from .const import (
    CONF_AZIMUTH_MAX,
    CONF_AZIMUTH_MIN,
    CONF_CO2,
    CONF_FAST_HUMIDITY,
    CONF_HEAT_POWER,
    CONF_HEATING,
    CONF_HUMIDITY,
    CONF_OPENING,
    CONF_OUTDOOR,
    CONF_PROFILE,
    CONF_SUN_INTENSITY,
    CONF_SUN_INTENSITY_MIN,
    CONF_SUN_POWER,
    CONF_SUN_POWER_MIN,
    CONF_TEMPERATURE,
    CONF_THERMOSTAT,
    DOMAIN,
    OPENING_DOOR,
    OPENING_WINDOW,
)
from .engine import (
    HEATING_INFERRED,
    HEATING_NONE,
    HEATING_PASSIVE,
    HEATING_THERMOSTAT,
    PROFILES,
)


def _sensor(
    device_class: SensorDeviceClass, *, multiple: bool = False
) -> selector.EntitySelector:
    return selector.EntitySelector(
        selector.EntitySelectorConfig(
            domain=Platform.SENSOR, device_class=device_class, multiple=multiple
        )
    )


def _select(key: str, options: list[str]) -> selector.SelectSelector:
    return selector.SelectSelector(
        selector.SelectSelectorConfig(options=options, translation_key=key)
    )


def _number(maximum: float, unit: str) -> selector.NumberSelector:
    return selector.NumberSelector(
        selector.NumberSelectorConfig(
            min=0,
            max=maximum,
            unit_of_measurement=unit,
            mode=selector.NumberSelectorMode.BOX,
        )
    )


_CLIMATE = selector.EntitySelector(
    selector.EntitySelectorConfig(domain=Platform.CLIMATE)
)

ROOM_SCHEMA = vol.Schema(
    {
        vol.Required(CONF_NAME): selector.TextSelector(),
        vol.Required(CONF_TEMPERATURE): _sensor(SensorDeviceClass.TEMPERATURE),
        vol.Required(CONF_HUMIDITY): _sensor(SensorDeviceClass.HUMIDITY),
        vol.Required(CONF_OUTDOOR): _sensor(
            SensorDeviceClass.TEMPERATURE, multiple=True
        ),
        vol.Optional(CONF_CO2): _sensor(SensorDeviceClass.CO2),
        vol.Optional(CONF_FAST_HUMIDITY): _sensor(SensorDeviceClass.HUMIDITY),
        vol.Required(CONF_OPENING, default=OPENING_WINDOW): _select(
            CONF_OPENING, [OPENING_WINDOW, OPENING_DOOR]
        ),
        vol.Required(CONF_PROFILE, default="standard"): _select(
            CONF_PROFILE, list(PROFILES)
        ),
        vol.Required(CONF_HEATING, default=HEATING_NONE): _select(
            CONF_HEATING,
            [HEATING_NONE, HEATING_THERMOSTAT, HEATING_INFERRED, HEATING_PASSIVE],
        ),
    }
)

# Second step, depending on how the room is heated
HEATING_SCHEMAS = {
    HEATING_THERMOSTAT: vol.Schema({vol.Required(CONF_THERMOSTAT): _CLIMATE}),
    HEATING_INFERRED: vol.Schema(
        {
            vol.Optional(CONF_HEAT_POWER): _sensor(SensorDeviceClass.POWER),
            vol.Optional(CONF_THERMOSTAT): _CLIMATE,
        }
    ),
    HEATING_PASSIVE: vol.Schema(
        {
            vol.Optional(CONF_SUN_POWER): _sensor(SensorDeviceClass.POWER),
            vol.Required(CONF_SUN_POWER_MIN, default=500): _number(
                1_000_000, UnitOfPower.WATT
            ),
            vol.Optional(CONF_SUN_INTENSITY): selector.EntitySelector(
                selector.EntitySelectorConfig(
                    domain=[Platform.SENSOR, Platform.NUMBER, "input_number"]
                )
            ),
            vol.Required(CONF_SUN_INTENSITY_MIN, default=10): _number(100, PERCENTAGE),
            vol.Required(CONF_AZIMUTH_MIN, default=0): _number(360, DEGREE),
            vol.Required(CONF_AZIMUTH_MAX, default=360): _number(360, DEGREE),
        }
    ),
}


class ClimsenseConfigFlow(ConfigFlow, domain=DOMAIN):
    """Adds or reconfigures a room."""

    VERSION = 1

    def __init__(self) -> None:
        """Initialize the flow."""
        self._data: dict[str, Any] = {}

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for the room and its sensors."""
        return await self._async_step_room("user", user_input)

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for changed sensors of an existing room."""
        return await self._async_step_room("reconfigure", user_input)

    async def _async_step_room(
        self, step_id: str, user_input: dict[str, Any] | None
    ) -> ConfigFlowResult:
        if user_input is None:
            return self._show_form(step_id, ROOM_SCHEMA)
        self._data = user_input
        if (heating := user_input[CONF_HEATING]) in HEATING_SCHEMAS:
            return self._show_form(heating, HEATING_SCHEMAS[heating])
        return self._finish()

    async def _async_step_heating(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        self._data |= user_input or {}
        return self._finish()

    # The step IDs shown by _show_form
    async_step_thermostat = _async_step_heating
    async_step_inferred = _async_step_heating
    async_step_passive = _async_step_heating

    def _show_form(self, step_id: str, schema: vol.Schema) -> ConfigFlowResult:
        if self.source == SOURCE_RECONFIGURE:
            entry = self._get_reconfigure_entry()
            schema = self.add_suggested_values_to_schema(
                schema, {CONF_NAME: entry.title, **entry.data}
            )
        return self.async_show_form(step_id=step_id, data_schema=schema)

    def _finish(self) -> ConfigFlowResult:
        title = self._data.pop(CONF_NAME)
        if self.source == SOURCE_RECONFIGURE:
            return self.async_update_reload_and_abort(
                self._get_reconfigure_entry(), title=title, data=self._data
            )
        return self.async_create_entry(title=title, data=self._data)
