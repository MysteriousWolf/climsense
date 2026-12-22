<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MysteriousWolf/climsense/main/custom_components/climsense/brand/dark_logo@2x.png">
    <img src="https://raw.githubusercontent.com/MysteriousWolf/climsense/main/custom_components/climsense/brand/logo@2x.png" alt="Climate Sense" height="96">
  </picture>
</p>

Climate Sense tells Home Assistant when a window is open or a room is being heated. It uses the temperature, humidity and CO2 sensors you already have, so you don't need a contact sensor on every window.

<!-- ha-marketplace:exclude-start -->
[![Release](https://img.shields.io/github/v/release/MysteriousWolf/climsense)](https://github.com/MysteriousWolf/climsense/releases)
[![Tests](https://github.com/MysteriousWolf/climsense/actions/workflows/test.yml/badge.svg)](https://github.com/MysteriousWolf/climsense/actions/workflows/test.yml)
[![License](https://img.shields.io/github/license/MysteriousWolf/climsense)](LICENSE)
<!-- ha-marketplace:exclude-end -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MysteriousWolf/climsense/main/resources/card-dark.png">
  <img src="https://raw.githubusercontent.com/MysteriousWolf/climsense/main/resources/card-light.png" alt="The dashboard card with three rooms: their temperature, humidity and air quality, and when each was open or heated" width="460">
</picture>

You can use it to:

- pause the heating while a window is open
- get a reminder when a window stays open
- see when each room was aired and heated

I built it for my own house and share it as it is. It may need some patience in yours.

## How it works

When you open a window in cold weather, the room gets colder and the air gets drier at the same time. If you have a CO2 sensor, that value drops too. Climate Sense looks for these changes happening together. When they stop or turn around, it considers the window closed.

- It usually takes a few minutes to notice.
- It only works while the room is at least 4 °C warmer than outside, so not in summer.
- It is an estimate. Do not use it for security.

## Which sensors it can use

| Sensor | Needed? | What it does |
| --- | --- | --- |
| Room temperature | Yes | Shows the room cooling down or warming up |
| Room humidity | Yes | Confirms that dry air from outside is coming in |
| Outdoor temperature | Yes | Shows whether it is cold enough outside. You can add more than one as a backup |
| CO2 | No | Drops quickly in fresh air, so an open window is noticed sooner |
| Second humidity sensor | No | Helps if it is near the window and reacts faster. It does not have to be accurate |
| Thermostat | No | Tells when the room is being heated |
| Heat pump or boiler power | No | Helps to notice heating in a room without a thermostat |
| Solar power or sun intensity | No | Tells whether the sun is warming a room that is not heated |

<!-- ha-marketplace:exclude-start -->
## Installation

You need Home Assistant 2026.3 or later.

1. Download the source code of the [latest release](https://github.com/MysteriousWolf/climsense/releases/latest).
2. Copy the `custom_components/climsense` folder into the `custom_components` folder of your Home Assistant configuration.
3. Restart Home Assistant.

To get updates in Home Assistant, you can instead [add this repository to the Marketplace](https://my.home-assistant.io/redirect/hacs_repository/?owner=MysteriousWolf&repository=climsense&category=integration), or to HACS before Home Assistant 2026.11. It is not in the catalog, so Home Assistant asks you to add it as a custom repository.
<!-- ha-marketplace:exclude-end -->

## Add a room

[![Open your Home Assistant instance and start setting up Climate Sense.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=climsense)

Or go to **Settings > Devices & services > Add integration** and search for **Climate Sense**. Do this once for each room.

1. **Choose the area.** The sensors and thermostat in it are filled in for you.
2. **Check the sensors**, and change any that are wrong.
3. **Choose what to detect:** a window or a door, the kind of sensor, and how the room is heated.

These are the choices for the kind of sensor or room:

| Choice | When to use it |
| --- | --- |
| Standard | The sensor is in a wall thermostat, or is slow. A window counts as closed after 40 minutes at the latest, so the heating is never off for long |
| Sensitive | The sensor is quick and precise |
| Buffer room | The room is not heated or has a lot of glass, so its temperature changes a lot |

And these are the choices for heating:

| Choice | When to use it |
| --- | --- |
| Do not track heating | You only want to know about the window |
| With a thermostat | The room has a thermostat in Home Assistant |
| Without a thermostat | The room is heated, but Home Assistant cannot see it. Climate Sense works it out from the room warming up |
| Not heated | You want to know what warms the room: the sun or the rest of the house |

To change a room later, open the integration and choose **Reconfigure** in the menu of the room.

## What you get

Every room becomes a device with these entities:

| Entity | What it shows |
| --- | --- |
| Window or Door | Open or closed. While open, its attributes show when it was probably opened and the temperature before that |
| Heating | Whether the room is being heated |
| Warming | For rooms that are not heated: whether the sun or the house is warming it |
| Temperature trend | How fast the temperature changes, in °C per hour. Turned off by default |

## Dashboard card

The card comes with the integration, there is nothing else to install. Edit your dashboard, add a card and search for **Climate Sense**. If it is not there, reload the page.

It shows all your rooms. The icon of a room turns blue while its window is open, orange while the room is heated and yellow while the sun warms it. Below it is a bar of the past hours. It uses the same colors. Point at it to see the times, swipe or drag it to look further back, and use the mouse wheel or two fingers to zoom. **Reset** below the bars takes you back. Select anything to see more about it, or point at a value for a small plot of the past day.

It can also show the outside above the rooms, if you choose a sensor for it in the editor. The bar then shows when it got warmer or colder by at least 0.2 °C an hour.

While a sensor has no value, such as shortly after a restart, the card shows its last one, dimmed.

If the sensor of a room also measures air quality, the card shows that too. It finds CO2, fine dust (PM2.5, PM10 and PM1), VOC, NO2, ozone, radon, and an overall rating if the sensor has one. You don't have to set anything up. The overall rating only appears when the air is bad and no other value explains it. A value that is too high gets a warning:

| Value | High | Very high |
| --- | --- | --- |
| CO2 | over 1000 ppm | over 2000 ppm |
| PM2.5 | over 15 µg/m³ | over 50 µg/m³ |
| PM10 | over 45 µg/m³ | over 120 µg/m³ |
| Overall rating | moderate | poor or worse |

The CO2 limits come from the German Environment Agency, and those for fine dust from the European Air Quality Index. The other values are shown without a warning.

You can change everything in the card editor: which rooms to show and in what order, their names and icons, and the colors.

Each room has the icon of its area. If the area has none, it has the one of its window or door. You can also choose another one in the editor.

In YAML, these are the options. All of them are optional:

```yaml
type: custom:climsense-card
title: Rooms
rooms:                    # all rooms by default
  - device: 0123456789    # device ID of the room
    name: Kitchen
    icon: mdi:window-shutter
    open_icon: mdi:window-shutter-open
    heating_icon: mdi:heat-wave
readings: true            # temperature and humidity
air: true                 # air quality
timeline: true
hours: 12                 # hours to show, 1 to 72
history: 48               # hours to look back, up to 168
outdoor_temperature: sensor.garden_temperature
outdoor_humidity: sensor.garden_humidity
outdoor_name: Garden
outdoor_icon: mdi:tree
open_color: blue          # a theme color or any CSS color
heating_color: deep-orange
sun_color: amber
cooling_color: teal       # getting colder outside
```

A theme can set the colors for all cards with `climsense-open-color`, `climsense-heating-color`, `climsense-sun-color` and `climsense-cooling-color`.

## Example: pause heating while a window is open

Replace the entity IDs with your own.

```yaml
triggers:
  - trigger: state
    entity_id: binary_sensor.living_room_window
    to: ["on", "off"]
actions:
  - action: climate.set_hvac_mode
    target:
      entity_id: climate.living_room
    data:
      hvac_mode: "{{ 'off' if trigger.to_state.state == 'on' else 'heat' }}"
```

## Help

Found a problem or have an idea? [Open an issue](https://github.com/MysteriousWolf/climsense/issues).

## Development

The detection is in [`engine.py`](custom_components/climsense/engine.py). It does not depend on Home Assistant and only looks at past values, so you can replay recorded history through it. The card is a [single file](custom_components/climsense/www/climsense-card.js) without a build step.

```sh
pip install -r requirements_test.txt
ruff check . && ruff format --check .
python -m pytest
node --test tests/card.test.mjs
```

The code is available under the [MIT license](LICENSE).
