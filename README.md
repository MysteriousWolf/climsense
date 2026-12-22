# Climate Sense for Home Assistant

Know when a window is open or the heating is running, using only the temperature and humidity sensors you already have. No contact sensors needed.

<!-- ha-marketplace:exclude-start -->
[![CI](https://github.com/MysteriousWolf/climsense/actions/workflows/ci.yml/badge.svg)](https://github.com/MysteriousWolf/climsense/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/MysteriousWolf/climsense)](LICENSE)
<!-- ha-marketplace:exclude-end -->

You can use it to:

- pause the heating while a window is open
- get a reminder when a window stays open
- see on a dashboard when each room was aired and heated

I built it for my own house and share it as it is. It may need some patience in yours.

## How it works

When you open a window in cold weather, the room gets colder and the air gets drier at the same time. Climate Sense watches for both happening together. When the room warms up again, or stops getting colder, it considers the window closed.

- It usually takes a few minutes to notice.
- It only works while the room is at least 4 °C warmer than outside, so not in summer.
- It is an estimate. Do not use it for security.

## What you get

Every room you add becomes a device with these entities:

| Entity | What it shows |
| --- | --- |
| Window or Door | Open or closed. While open, its attributes show when it was probably opened and the temperature before that |
| Heating | Whether the room is being heated |
| Warming | For rooms without heating: whether the sun or the rest of the house is warming it |
| Temperature trend | How fast the temperature changes, in °C per hour. Turned off by default |

<!-- ha-marketplace:exclude-start -->
## Installation

You need Home Assistant 2026.3 or later.

1. Download this repository.
2. Copy the `custom_components/climsense` folder into the `custom_components` folder of your Home Assistant configuration.
3. Restart Home Assistant.
<!-- ha-marketplace:exclude-end -->

## Setup

[![Open your Home Assistant instance and start setting up Climate Sense.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=climsense)

Or go to **Settings > Devices & services > Add integration** and search for **Climate Sense**. Do this once for each room.

You need a temperature sensor and a humidity sensor in the room, and a temperature sensor outside. These are optional and help it notice sooner:

- **CO2 sensor:** fresh air also lowers the CO2 level.
- **Fast humidity sensor:** a second one close to the window. It does not have to be accurate.

If you choose more than one outdoor sensor, the first one that works is used.

### Detection profile

| Profile | Choose it for |
| --- | --- |
| Standard | The sensor in a wall thermostat, or another slow one. Considers a window closed after 40 minutes at the latest, so the heating is never off for long |
| Sensitive | A quick and precise sensor |
| Buffer room | A room that is not heated or has a lot of glass, where the temperature swings a lot |

### Heating

| Option | Choose it when |
| --- | --- |
| Not tracked | You only want to know about the window |
| Has a thermostat | The room has a thermostat in Home Assistant |
| Heated without a thermostat | Home Assistant cannot see the heating. It is then worked out from the room warming up. A power sensor on the heat pump makes this more reliable |
| Not heated | You want to know what warms the room: the sun or the house |

For a room that is not heated, you can enter the directions between which the sun reaches the glass. East is 90°, south is 180° and west is 270°.

To change a room later, open the integration and choose **Reconfigure** in the menu of the room.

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

## Development

The detection is in [`engine.py`](custom_components/climsense/engine.py). It does not depend on Home Assistant and only looks at past values, so you can replay recorded history through it.

```sh
pip install -r requirements_test.txt
ruff check . && ruff format --check .
python -m pytest
```

The code is available under the [MIT license](LICENSE).
