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
from homeassistant.core import callback
from homeassistant.data_entry_flow import section
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import selector

from .const import (
    CONF_AREA,
    CONF_AZIMUTH_MAX,
    CONF_AZIMUTH_MIN,
    CONF_CO2,
    CONF_FAST_HUMIDITY,
    CONF_HEAT_POWER,
    CONF_HEATING,
    CONF_HUMIDITY,
    CONF_MORE,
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
from .suggest import async_suggest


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
        selector.SelectSelectorConfig(
            options=options,
            translation_key=key,
            mode=selector.SelectSelectorMode.LIST,
        )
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

AREA_SCHEMA = vol.Schema({vol.Optional(CONF_AREA): selector.AreaSelector()})

SENSORS_SCHEMA = vol.Schema(
    {
        vol.Required(CONF_NAME): selector.TextSelector(),
        vol.Required(CONF_TEMPERATURE): _sensor(SensorDeviceClass.TEMPERATURE),
        vol.Required(CONF_HUMIDITY): _sensor(SensorDeviceClass.HUMIDITY),
        vol.Required(CONF_OUTDOOR): _sensor(
            SensorDeviceClass.TEMPERATURE, multiple=True
        ),
        vol.Optional(CONF_CO2): _sensor(SensorDeviceClass.CO2),
        vol.Required(CONF_MORE): section(
            vol.Schema(
                {vol.Optional(CONF_FAST_HUMIDITY): _sensor(SensorDeviceClass.HUMIDITY)}
            ),
            {"collapsed": True},
        ),
    }
)

DETECTION_SCHEMA = vol.Schema(
    {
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

# Last step, depending on how the room is heated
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
        self._suggested: dict[str, Any] = {}

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for the area, to suggest its sensors."""
        areas = ar.async_get(self.hass)
        if user_input is None:
            # Rooms usually share the outdoor sensors
            if entries := self._async_current_entries():
                self._suggested[CONF_OUTDOOR] = entries[-1].data[CONF_OUTDOOR]
            if areas.areas:
                return self.async_show_form(step_id="user", data_schema=AREA_SCHEMA)
        elif area := areas.async_get_area(user_input.get(CONF_AREA, "")):
            self._data[CONF_AREA] = area.id
            self._suggested |= async_suggest(self.hass, area.id)
            self._suggested[CONF_NAME] = area.name
            if CONF_THERMOSTAT in self._suggested:
                self._suggested[CONF_HEATING] = HEATING_THERMOSTAT
        return await self.async_step_sensors()

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Change an existing room, starting from its current settings."""
        entry = self._get_reconfigure_entry()
        self._suggested = {CONF_NAME: entry.title, **entry.data}
        if CONF_AREA in entry.data:
            self._data[CONF_AREA] = entry.data[CONF_AREA]
        return await self.async_step_sensors()

    async def async_step_sensors(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for the sensors of the room."""
        errors = {}
        if user_input is not None:
            values = {**user_input, **user_input[CONF_MORE]}
            del values[CONF_MORE]
            if not (errors := self._sensor_errors(values)):
                self._data |= values
                return self._show_form("detection", DETECTION_SCHEMA)
            self._suggested |= values
        return self._show_form("sensors", SENSORS_SCHEMA, errors)

    @callback
    def _sensor_errors(self, values: dict[str, Any]) -> dict[str, str]:
        if not values[CONF_OUTDOOR]:
            return {CONF_OUTDOOR: "outdoor_missing"}
        if values[CONF_TEMPERATURE] in values[CONF_OUTDOOR]:
            return {CONF_OUTDOOR: "outdoor_is_room"}
        if values.get(CONF_FAST_HUMIDITY) == values[CONF_HUMIDITY]:
            return {"base": "fast_humidity_same"}
        current = self.context.get("entry_id")
        if any(
            entry.data[CONF_TEMPERATURE] == values[CONF_TEMPERATURE]
            for entry in self._async_current_entries()
            if entry.entry_id != current
        ):
            return {CONF_TEMPERATURE: "already_used"}
        return {}

    async def async_step_detection(
        self, user_input: dict[str, Any]
    ) -> ConfigFlowResult:
        """Ask what to detect and how."""
        self._data |= user_input
        if (heating := user_input[CONF_HEATING]) in HEATING_SCHEMAS:
            return self._show_form(heating, HEATING_SCHEMAS[heating])
        return self._finish()

    async def _async_step_heating(self, user_input: dict[str, Any]) -> ConfigFlowResult:
        self._data |= user_input
        return self._finish()

    # The step IDs shown by async_step_detection
    async_step_thermostat = _async_step_heating
    async_step_inferred = _async_step_heating
    async_step_passive = _async_step_heating

    def _show_form(
        self, step_id: str, schema: vol.Schema, errors: dict[str, str] | None = None
    ) -> ConfigFlowResult:
        return self.async_show_form(
            step_id=step_id,
            data_schema=self.add_suggested_values_to_schema(
                schema, {**self._suggested, CONF_MORE: self._suggested}
            ),
            errors=errors,
        )

    def _finish(self) -> ConfigFlowResult:
        title = self._data.pop(CONF_NAME)
        if self.source == SOURCE_RECONFIGURE:
            return self.async_update_reload_and_abort(
                self._get_reconfigure_entry(), title=title, data=self._data
            )
        return self.async_create_entry(title=title, data=self._data)
