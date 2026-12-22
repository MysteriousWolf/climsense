"""Constants for Climate Sense."""

from datetime import timedelta
from logging import getLogger

DOMAIN = "climsense"
LOGGER = getLogger(__package__)

# Recorded history replayed at startup, so the detector does not start blind
WARMUP = timedelta(hours=3)

CONF_AREA = "area"
CONF_TEMPERATURE = "temperature"
CONF_HUMIDITY = "humidity"
CONF_CO2 = "co2"
CONF_FAST_HUMIDITY = "fast_humidity"
CONF_MORE = "more"
CONF_OUTDOOR = "outdoor"
CONF_OPENING = "opening"
CONF_PROFILE = "profile"
CONF_HEATING = "heating"
CONF_THERMOSTAT = "thermostat"
CONF_HEAT_POWER = "heat_power"
CONF_SUN_POWER = "sun_power"
CONF_SUN_POWER_MIN = "sun_power_min"
CONF_SUN_INTENSITY = "sun_intensity"
CONF_SUN_INTENSITY_MIN = "sun_intensity_min"
CONF_AZIMUTH_MIN = "azimuth_min"
CONF_AZIMUTH_MAX = "azimuth_max"

OPENING_WINDOW = "window"
OPENING_DOOR = "door"
