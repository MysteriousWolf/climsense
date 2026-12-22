/**
 * Climate Sense card: every room with its readings, what is open or heating now,
 * and a timeline of the past hours.
 */
// Colors by state of the heating or warming sensor. The icons come from Home Assistant.
const WARMTH = { on: "heat", house: "heat", sun: "sun" };
const COLOR_OPTIONS = {
  open_color: "--open",
  heating_color: "--heat",
  sun_color: "--sun",
  cooling_color: "--cold",
};
const OUTSIDE = {
  warmer: { color: "heat", icon: "mdi:thermometer-chevron-up", text: "Getting warmer" },
  colder: { color: "cold", icon: "mdi:thermometer-chevron-down", text: "Getting colder" },
};
const MIN_VIEW = 1; // hours
const HOUR = 3600;
const AIR_LABELS = {
  co2: "CO₂",
  rating: "Air quality",
  pm25: "PM2.5",
  pm10: "PM10",
  pm1: "PM1",
  volatile_organic_compounds: "VOC",
  volatile_organic_compounds_parts: "VOC",
  nitrogen_dioxide: "NO₂",
  ozone: "Ozone",
  radon: "Radon",
  aqi: "AQI",
};
// Home Assistant has the same icon for all others, so with more than one they need a name
const OWN_ICON = ["co2", "radon", "aqi"];
// From which value it is high, and from which it is very high. CO2: German
// Environment Agency. Particles: moderate and poor in the European Air Quality Index.
const AIR_LIMITS = { co2: [1000, 2000], pm25: [15, 50], pm10: [45, 120] };
const NUMBER_LOCALES = {
  comma_decimal: "en-US",
  decimal_comma: "de",
  space_comma: "fr",
  quote_decimal: "de-CH",
  none: "en-US",
};
const RATINGS = { moderate: "high", poor: "bad", very_poor: "bad", extremely_poor: "bad" };

/** Return "high" or "bad" for a value that deserves a warning. */
export const airLevel = (kind, value) => {
  if (kind === "rating") return RATINGS[value];
  const [high, bad] = AIR_LIMITS[kind] ?? [];
  if (Number(value) > bad) return "bad";
  return Number(value) > high ? "high" : undefined;
};

const STYLE = `
  :host {
    --open: var(--climsense-open-color, #2a78d6);
    --heat: var(--climsense-heating-color, #d9480f);
    --sun: var(--climsense-sun-color, #cc8f00);
    --cold: var(--climsense-cooling-color, #1aa39a);
    --high: var(--warning-color, #ffa600);
    --bad: var(--error-color, #db4437);
  }
  ha-card { height: 100%; box-sizing: border-box; overflow: hidden; padding: 12px 16px; container-type: inline-size; }
  h2 { margin: 0 0 12px; font-size: var(--ha-font-size-l, 16px); font-weight: 500; }
  .room {
    display: grid; grid-template-columns: 36px auto minmax(0, 1fr) auto auto;
    column-gap: 12px; align-items: start;
  }
  .room > :first-child { grid-row: 1 / 3; }
  .room + .room { margin-top: 16px; }
  /* The icons of Home Assistant are inline, which moves them off center */
  ha-icon, ha-state-icon { display: flex; flex: none; --ha-icon-display: block; }
  button {
    font: inherit; color: inherit; background: none; border: 0; padding: 0;
    cursor: pointer; text-align: start; border-radius: 4px; white-space: nowrap;
  }
  button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .badge {
    width: 36px; height: 36px; border-radius: 50%; position: relative;
    display: flex; align-items: center; justify-content: center;
    color: var(--secondary-text-color); --mdc-icon-size: 24px;
  }
  .badge::before {
    content: ""; position: absolute; inset: 0; border-radius: 50%;
    background: currentColor; opacity: 0.2;
  }
  .open { color: var(--open); }
  .heat { color: var(--heat); }
  .sun { color: var(--sun); }
  .cold { color: var(--cold); }
  .high { color: var(--high); }
  .bad { color: var(--bad); }
  .name, .state { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name { grid-column: 2 / 4; font-size: 14px; line-height: 20px; font-weight: 500; }
  .state, .stats { grid-row: 2; font-size: 12px; line-height: 16px; color: var(--secondary-text-color); }
  .state { grid-column: 2; }
  .state:not(:has(+ .stats)) { grid-column: 2 / 4; }
  .stats { grid-column: 3; display: flex; column-gap: 10px; margin-inline-start: -2px;
    font-variant-numeric: tabular-nums; }
  .stat { display: flex; align-items: center; gap: 4px; --mdc-icon-size: 16px; }
  .stat.alert { color: var(--primary-text-color); }
  /* Too many to fit next to the status */
  .stats.many { grid-row: 3; grid-column: 2 / -1; flex-wrap: wrap; margin: 0; line-height: 18px; }
  .big { grid-row: 1 / 3; display: flex; font-size: 34px; line-height: 36px; letter-spacing: -1px; font-variant-numeric: tabular-nums; }
  .big small { font-size: 14px; line-height: 18px; letter-spacing: 0; margin-inline-start: 2px;
    color: var(--secondary-text-color); }
  .humidity { grid-column: 4; color: var(--secondary-text-color); }
  .temperature { grid-column: 5; }
  .old { opacity: 0.5; }
  @container (max-width: 400px) {
    .big { font-size: 30px; }
    .big small { line-height: 24px; }
    .stats { grid-row: 3; grid-column: 2 / -1; margin: 0; line-height: 18px; }
  }
  @container (max-width: 300px) {
    .room { column-gap: 8px; }
    .big { font-size: 24px; }
    .big small { font-size: 12px; line-height: 27px; }
  }
  /* Right to left, so that it starts at the end: now */
  .scroll {
    grid-column: 1 / -1; margin-top: 8px; border-radius: 5px; direction: rtl;
    overflow: auto hidden; scrollbar-width: none; overscroll-behavior-x: contain;
    touch-action: pan-x pan-y;
  }
  .scroll::-webkit-scrollbar { display: none; }
  .bar, .axis { direction: ltr; width: var(--length, 100%); position: relative; }
  .bar { display: block; height: 18px; border-radius: 5px; overflow: clip; }
  .bar::before {
    content: ""; position: absolute; inset: 0; background: var(--primary-text-color); opacity: 0.07;
  }
  .span {
    position: absolute; top: 0; bottom: 0; min-width: 2px; background: currentColor;
    display: flex; align-items: center; justify-content: center; overflow: clip; --mdc-icon-size: 14px;
    container-type: inline-size;
  }
  /* Openings are short but matter most, so they are always wide enough for their icon */
  .span.open { min-width: 18px; }
  @container (max-width: 15px) {
    .span > * { display: none; }
  }
  /* Heating is normal, an open window is what should catch the eye */
  .span.heat { background: color-mix(in srgb, var(--heat) 75%, var(--card-background-color, #fff)); }
  .span.cold { background: color-mix(in srgb, var(--cold) 75%, var(--card-background-color, #fff)); }
  /* Stay in view while a part of the span is */
  .span > * { color: #fff; position: sticky; left: 4px; right: 4px; }
  .gap {
    position: absolute; top: 0; bottom: 0; opacity: 0.3;
    background: repeating-linear-gradient(135deg, var(--secondary-text-color) 0 1px, transparent 1px 5px);
  }
  .footer { position: relative; margin-top: 4px; }
  .footer .scroll { margin: 0; border-radius: 0; }
  .reset {
    position: absolute; inset: -4px 0 -4px auto; padding-inline: 8px 2px;
    display: flex; align-items: center; gap: 3px; font-size: 12px; color: var(--primary-color);
    background: var(--card-background-color, #fff); --mdc-icon-size: 14px;
  }
  .reset[hidden] { display: none; }
  .axis { height: 14px; line-height: 14px; font-size: 11px;
    color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
  .axis span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
  .message { color: var(--secondary-text-color); }
  .tip {
    position: fixed; z-index: 10; pointer-events: none; padding: 4px 10px; border-radius: 8px;
    font-size: 12px; line-height: 16px; white-space: nowrap; transform: translate(-50%, -100%);
    color: var(--primary-text-color); font-variant-numeric: tabular-nums;
    background: var(--card-background-color, #fff); border: 1px solid var(--divider-color, #8883);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
  }
  .tip[hidden] { display: none; }
  .popup {
    position: fixed; z-index: 10; pointer-events: none; padding: 10px 12px; border-radius: 12px;
    font-size: 12px; line-height: 16px; color: var(--secondary-text-color);
    background: var(--card-background-color, #fff); border: 1px solid var(--divider-color, #8883);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28); font-variant-numeric: tabular-nums;
    transition: opacity 120ms;
  }
  .popup[hidden] { display: block; opacity: 0; }
  .popup div { display: flex; justify-content: space-between; gap: 16px; }
  .popup b { font-weight: 500; color: var(--primary-text-color); }
  .popup svg { display: block; width: 100%; margin: 8px 0 6px; overflow: visible; color: var(--primary-color); }
  .popup .line { vector-effect: non-scaling-stroke; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .popup .area { fill: currentColor; opacity: 0.12; }
`;

const el = (tag, props = {}, ...children) => {
  const { style, ...rest } = props;
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(rest)) {
    if (key.includes("-")) node.setAttribute(key, value);
    else node[key] = value;
  }
  Object.assign(node.style, style);
  node.append(...children.filter((child) => child != null));
  return node;
};
const icon = (name) => el("ha-icon", { icon: name, "aria-hidden": "true" });
const POPUP_HOURS = 24;
const POPUP = { width: 200, height: 56 };
// The smallest range of a plot, so that noise does not look like a change
const MIN_RANGE = { temperature: 1, humidity: 5, co2: 100, pm25: 5, pm10: 5, pm1: 5 };

/** Average numeric changes into evenly spaced [time, value] points for a plot. */
export const toTrend = (changes, start, end, count = 96) => {
  const size = (end - start) / count;
  const points = [];
  let last;
  let index = 0;
  for (let step = 0; step < count; step++) {
    const until = start + (step + 1) * size;
    const values = [];
    for (; index < changes.length && changes[index][0] < until; index++) {
      const value = Number.parseFloat(changes[index][1]);
      last = Number.isNaN(value) ? undefined : value;
      if (last !== undefined && changes[index][0] >= start) values.push(last);
    }
    const value = values.length ? values.reduce((a, b) => a + b) / values.length : last;
    if (value !== undefined) points.push([until - size / 2, value]);
  }
  return points;
};

/**
 * When it got warmer or colder, as [start, end, "warmer" or "colder"] spans. Compares
 * each quarter of an hour with those up to an hour around it, so that a cloud does not count.
 */
export const toDirections = (changes, start, end, perHour = 0.2) => {
  const step = 900;
  // Always the same quarters, or the spans would move with every update
  const first = Math.floor(start / step) - 4;
  const count = Math.ceil(end / step) - first;
  const values = [];
  for (const [time, value] of toTrend(changes, first * step, (first + count) * step, count)) {
    values[Math.floor(time / step) - first] = value;
  }
  const directions = Array.from({ length: count }, (_, index) => {
    let from = index;
    let to = index;
    while (from > index - 4 && values[from - 1] !== undefined) from--;
    while (to < index + 4 && values[to + 1] !== undefined) to++;
    const rate = to - from < 4 ? 0 : ((values[to] - values[from]) / (to - from)) * 4;
    const direction = rate >= perHour ? "warmer" : rate <= -perHour ? "colder" : "steady";
    return [(first + index) * step, direction];
  });
  return toSpans(directions, start, end).filter(
    ([from, to, direction]) => direction !== "steady" && to - from >= Math.min(2700, end - start),
  );
};

/** A theme color name, like "blue", or any CSS color. */
const cssColor = (color) => (/^[a-z-]+$/.test(color) ? `var(--${color}-color, ${color})` : color);
/** The rooms to show, each with its own settings. Accepts the devices option of 26.1. */
export const roomOptions = (config) =>
  (config.rooms ?? config.devices ?? []).map((room) =>
    typeof room === "string" ? { device: room } : room,
  );
const missing = (state) => !state || state === "unavailable" || state === "unknown";

/** Turn state changes into [start, end, state] spans between two times. */
export const toSpans = (changes, start, end) => {
  const spans = [];
  changes.forEach(([time, state], index) => {
    const from = Math.max(time, start);
    const to = Math.min(changes[index + 1]?.[0] ?? end, end);
    if (to <= from) return;
    const last = spans.at(-1);
    if (last && last[2] === state && last[1] >= from) last[1] = to;
    else spans.push([from, to, state]);
  });
  return spans;
};

class ClimsenseCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tip = el("div", { className: "tip", hidden: true });
    this._popup = el("div", { className: "popup", hidden: true });
    this._card = el("ha-card");
    this.shadowRoot.append(el("style", { textContent: STYLE }), this._card, this._tip, this._popup);
    this._plots = new Map();
    this._history = new Map();
    this._last = new Map();
    // Hours in view, how far that is scrolled back in pixels, and when either last changed
    this._hours = 12;
    this._back = 0;
    this._scrolled = 0;
    // Remember when the page was scrolled, to not zoom when the timeline passes by
    this._onPageWheel = (event) => {
      if (!event.composedPath().some((node) => node.classList?.contains("scroll"))) {
        this._pageWheel = Date.now();
      }
    };
  }

  static getStubConfig() {
    return { hours: 12 };
  }

  static getConfigForm() {
    const labels = {
      title: "Title",
      rooms: "Rooms",
      hours: "Hours to show",
      history: "Hours to look back",
      timeline: "Show timeline",
      readings: "Show temperature and humidity",
      air: "Show air quality",
      outside: "Outside",
      outdoor_temperature: "Temperature",
      outdoor_humidity: "Humidity",
      outdoor_name: "Name",
      outdoor_icon: "Icon",
      colors: "Colors",
      open_color: "Open",
      heating_color: "Heating",
      sun_color: "Sun",
      cooling_color: "Getting colder",
    };
    const helpers = {
      rooms:
        "Leave empty to show all rooms. Icons are those of the areas, unless you choose others here.",
      outdoor_temperature: "Shows outside above the rooms, and when it got warmer or colder.",
    };
    const flag = (name) => ({ name, default: true, selector: { boolean: {} } });
    const icon = (label) => ({ label, selector: { icon: {} } });
    return {
      schema: [
        { name: "title", selector: { text: {} } },
        {
          name: "rooms",
          selector: {
            object: {
              multiple: true,
              label_field: "device",
              description_field: "name",
              fields: {
                device: {
                  label: "Room",
                  required: true,
                  selector: { device: { filter: { integration: "climsense" } } },
                },
                name: { label: "Name", selector: { text: {} } },
                icon: icon("Icon"),
                open_icon: icon("Icon while open"),
                heating_icon: icon("Icon of heating in the timeline"),
              },
            },
          },
        },
        {
          name: "outside",
          type: "expandable",
          flatten: true,
          icon: "mdi:tree-outline",
          schema: [
            ...["temperature", "humidity"].map((kind) => ({
              name: `outdoor_${kind}`,
              selector: { entity: { filter: { domain: "sensor", device_class: kind } } },
            })),
            { name: "outdoor_name", selector: { text: {} } },
            { name: "outdoor_icon", selector: { icon: {} } },
          ],
        },
        flag("readings"),
        flag("air"),
        flag("timeline"),
        {
          type: "grid",
          name: "",
          schema: [
            { name: "hours", default: 12, selector: { number: { min: 1, max: 72, mode: "box" } } },
            { name: "history", default: 48, selector: { number: { min: 1, max: 168, mode: "box" } } },
          ],
        },
        {
          name: "colors",
          type: "expandable",
          flatten: true,
          icon: "mdi:palette",
          schema: Object.keys(COLOR_OPTIONS).map((name) => ({ name, selector: { ui_color: {} } })),
        },
      ],
      computeLabel: (field) => labels[field.name],
      computeHelper: (field) => helpers[field.name],
    };
  }

  setConfig(config) {
    const hours = Number(config.hours ?? 12);
    if (!(hours >= 1 && hours <= 72)) throw new Error("hours has to be between 1 and 72");
    const history = Math.max(Number(config.history ?? 48), hours);
    if (!(history <= 168)) throw new Error("history has to be at most 168");
    if (!Array.isArray(config.rooms ?? config.devices ?? [])) {
      throw new Error("rooms has to be a list");
    }
    for (const [option, variable] of Object.entries(COLOR_OPTIONS)) {
      if (config[option]) this.style.setProperty(variable, cssColor(config[option]));
      else this.style.removeProperty(variable);
    }
    this._config = { readings: true, air: true, timeline: true, ...config, hours, history };
    this._setHours(hours);
    this._back = 0;
    this._shown = undefined;
    this._update();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._loadRooms();
    this._update();
  }

  connectedCallback() {
    this._timer = setInterval(() => {
      // Nobody is looking at the past anymore
      if (Date.now() - this._scrolled > 60000) this._reset();
      this._render();
    }, 60000);
    window.addEventListener("wheel", this._onPageWheel, { passive: true, capture: true });
    if (this._hass) this._loadRooms();
    this._shown = undefined;
    this._update();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    clearTimeout(this._later);
    this._closePlot();
    window.removeEventListener("wheel", this._onPageWheel, { capture: true });
    this._unsubscribe();
  }

  getCardSize() {
    const rows = this._visibleRooms().length + (this._outdoor() ? 1 : 0);
    return 1 + (rows || 1) * (this._config?.timeline ? 2 : 1);
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  async _loadRooms() {
    try {
      this._rooms = await this._hass.callWS({ type: "climsense/rooms" });
      this._error = undefined;
    } catch (error) {
      this._error = error?.message ?? String(error);
    }
    this._shown = undefined;
    this._update();
  }

  _visibleRooms() {
    const rooms = this._rooms ?? [];
    const options = roomOptions(this._config ?? {});
    if (!options.length) return rooms;
    return options.flatMap(({ device, name, ...icons }) => {
      const room = rooms.find((known) => known.device_id === device);
      return room ? [{ ...room, icons, name: name || room.name }] : [];
    });
  }

  /** The sensors of the outside, as those of a room. */
  _outdoor() {
    const { outdoor_temperature: temperature, outdoor_humidity: humidity } = this._config ?? {};
    if (!temperature || !this._hass?.states[temperature]) return undefined;
    return humidity ? { temperature, humidity } : { temperature };
  }

  /** Render only when something this card shows has changed. */
  _update() {
    if (!this._config || !this._hass) return;
    const { states, locale, themes } = this._hass;
    const shown = [
      locale,
      themes,
      ...this._visibleRooms().flatMap((room) =>
        [room.entities, room.sensors, room.air].flatMap(Object.values).map((id) => states[id]),
      ),
      ...Object.values(this._outdoor() ?? {}).map((id) => states[id]),
    ];
    if (this._shown?.length === shown.length && shown.every((s, i) => s === this._shown[i])) return;
    this._shown = shown;
    this._subscribe();
    this._recall();
    this._render();
  }

  /**
   * Remember readings, and look up those that are missing. Many sensors are unknown
   * after a restart until they report again.
   */
  async _recall() {
    const ids = this._visibleRooms().flatMap((room) => [
      ...Object.values(room.sensors),
      ...Object.values(room.air),
    ]);
    ids.push(...Object.values(this._outdoor() ?? {}));
    const lost = [];
    for (const id of ids) {
      const state = this._hass.states[id];
      if (state && !missing(state.state)) this._last.set(id, state.state);
      else if (state && !this._last.has(id)) lost.push(id);
    }
    if (!lost.length) return;
    // Ask only once for each
    for (const id of lost) this._last.set(id, undefined);
    try {
      const history = await this._hass.callWS({
        type: "history/history_during_period",
        start_time: new Date(Date.now() - 24 * HOUR * 1000).toISOString(),
        entity_ids: lost,
        minimal_response: true,
        no_attributes: true,
      });
      for (const id of lost) {
        const last = history[id]?.findLast(({ s }) => !missing(s));
        if (last) this._last.set(id, this._last.get(id) ?? last.s);
      }
      this._render();
    } catch {
      // Without the recorder there is nothing to look up
    }
  }

  /** The state of a reading, or the last known one marked as old. */
  _current(entityId) {
    const state = this._hass.states[entityId];
    if (!state || !missing(state.state)) return state;
    return { ...state, state: this._last.get(entityId) ?? "", old: true };
  }

  _tracked(room) {
    const { opening, heating, warming } = room.entities;
    return [opening, heating ?? warming].filter((id) => id && this._hass.states[id]);
  }

  async _subscribe() {
    const ids = this._config.timeline ? this._visibleRooms().flatMap((r) => this._tracked(r)) : [];
    const outdoor = this._config.timeline && this._outdoor();
    if (outdoor) ids.push(outdoor.temperature);
    const key = JSON.stringify([ids, this._config.history]);
    if (!this.isConnected || key === this._streamKey) return;
    this._unsubscribe();
    this._streamKey = key;
    if (!ids.length) return;
    const start = new Date(Date.now() - this._config.history * HOUR * 1000);
    const stream = this._hass.connection.subscribeMessage(
      (message) => {
        if (this._stream === stream) this._merge(message.states ?? {});
      },
      {
        type: "history/stream",
        entity_ids: ids,
        start_time: start.toISOString(),
        minimal_response: true,
        no_attributes: true,
      },
    );
    this._stream = stream;
    // Without the recorder there is no history, the card then shows only the present
    stream.catch(() => {
      if (this._stream === stream) this._stream = undefined;
    });
  }

  _unsubscribe() {
    this._stream?.then((stop) => stop()).catch(() => {});
    this._stream = undefined;
    this._streamKey = undefined;
    this._history.clear();
  }

  _merge(states) {
    const oldest = Date.now() / 1000 - this._config.history * HOUR;
    for (const [id, changes] of Object.entries(states)) {
      // By time, as the stream repeats itself after a reconnect
      const known = new Map(this._history.get(id));
      for (const { s, lc, lu } of changes) known.set(lc ?? lu, s);
      const sorted = [...known].sort((a, b) => a[0] - b[0]);
      const first = sorted.findLastIndex(([time]) => time <= oldest);
      this._history.set(id, sorted.slice(Math.max(first, 0)));
    }
    this._render();
  }

  _time(seconds) {
    const { language, time_format: format, time_zone: zone } = this._hass.locale ?? {};
    return new Date(seconds * 1000).toLocaleTimeString(language, {
      hour: "2-digit",
      minute: "2-digit",
      ...(format === "12" || format === "24" ? { hourCycle: format === "12" ? "h12" : "h23" } : {}),
      ...(zone === "server" ? { timeZone: this._hass.config.time_zone } : {}),
    });
  }

  _moreInfo(entityId) {
    this.dispatchEvent(
      new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId } }),
    );
  }

  _render() {
    if (!this._config || !this._hass) return;
    clearTimeout(this._later);
    // Replacing the content would stop the scrolling
    if (this._dragging || Date.now() - this._scrolled < 300) {
      this._later = setTimeout(() => this._render(), 400);
      return;
    }
    this._tip.hidden = true;
    const rooms = this._visibleRooms();
    // Keep keyboard focus, as the content is replaced
    const focused = this.shadowRoot.activeElement?.dataset.key;
    const content = [];
    if (this._config.title) content.push(el("h2", { textContent: this._config.title }));
    const outdoor = this._outdoor();
    if (outdoor) content.push(this._outside(outdoor));
    if (rooms.length || (outdoor && !this._error)) {
      content.push(...rooms.map((room) => this._room(room)));
      if (this._config.timeline) content.push(this._footer());
    } else if (this._rooms || this._error) {
      content.push(
        el("div", {
          className: "message",
          textContent:
            this._error ??
            "No rooms yet. Add one with the Climate Sense integration under Settings > Devices & services.",
        }),
      );
    }
    this._card.replaceChildren(...content);
    this._scrollTo(this._back);
    // The value below the pointer was replaced, and may be gone
    if (this._plotted) {
      setTimeout(() => {
        const key = CSS.escape(this._plotted ?? "");
        if (!this._card.querySelector(`[data-key="${key}"]:is(:hover, :focus-visible)`)) this._closePlot();
      }, 300);
    }
    if (focused) this._card.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  }

  _button(entityId, key, props, ...children) {
    const button = el("button", { type: "button", ...props }, ...children);
    button.dataset.key = `${key}:${entityId}`;
    button.addEventListener("click", () => this._moreInfo(entityId));
    return button;
  }

  /** The icon of the area of the room, or else of the area of its sensor. */
  _areaIcon(room) {
    const { areas = {}, devices = {}, entities = {} } = this._hass;
    const sensor = entities[room.sensors.temperature];
    const area =
      devices[room.device_id]?.area_id ?? sensor?.area_id ?? devices[sensor?.device_id]?.area_id;
    return areas[area]?.icon || undefined;
  }

  /** The icon of an entity in a state, as everywhere in Home Assistant, or the chosen one. */
  _icon(entityId, stateValue, chosen) {
    const stateObj = this._hass.states[entityId];
    return el("ha-state-icon", {
      "aria-hidden": "true",
      hass: this._hass,
      stateObj: { ...stateObj, state: stateValue },
      stateValue,
      icon: chosen,
    });
  }

  /** Round, as a glance needs no hundredths. The dialog shows the exact value. */
  _number(state, digits = 0) {
    const value = Number.parseFloat(state.state);
    if (Number.isNaN(value)) return "–";
    const { language, number_format: format } = this._hass.locale ?? {};
    return value.toLocaleString(NUMBER_LOCALES[format] ?? language, {
      maximumFractionDigits: digits,
      minimumFractionDigits: digits,
      useGrouping: false,
    });
  }

  /** Show a small plot while the pointer or focus is on a value. A tap opens the dialog. */
  _plotOnHover(button, kind, entityId, label) {
    const open = () => {
      clearTimeout(this._opening);
      // Not while the pointer only passes by
      const wait = this._plotted ? 0 : 150;
      this._plotted = button.dataset.key;
      this._opening = setTimeout(() => this._openPlot(button, kind, entityId, label), wait);
    };
    button.addEventListener("pointerenter", (event) => event.pointerType !== "touch" && open());
    button.addEventListener("pointerleave", () => this._closePlot());
    button.addEventListener("focus", () => button.matches(":focus-visible") && open());
    button.addEventListener("blur", () => this._closePlot());
    return button;
  }

  _closePlot() {
    clearTimeout(this._opening);
    this._plotted = undefined;
    this._popup.hidden = true;
  }

  async _loadPlot(entityId) {
    const known = this._plots.get(entityId);
    if (known && Date.now() - known.time < 60000) return known.changes;
    const history = await this._hass.callWS({
      type: "history/history_during_period",
      start_time: new Date(Date.now() - POPUP_HOURS * HOUR * 1000).toISOString(),
      entity_ids: [entityId],
      minimal_response: true,
      no_attributes: true,
    });
    const changes = (history[entityId] ?? []).map(({ s, lc, lu }) => [lc ?? lu, s]);
    this._plots.set(entityId, { time: Date.now(), changes });
    return changes;
  }

  async _openPlot(button, kind, entityId, label) {
    const key = button.dataset.key;
    let changes;
    try {
      changes = await this._loadPlot(entityId);
    } catch {
      return;
    }
    if (this._plotted !== key) return;
    const end = Date.now() / 1000;
    const start = end - POPUP_HOURS * HOUR;
    const points = toTrend(changes, start, end);
    if (points.length < 2) return;

    const state = this._current(entityId);
    const digits = kind === "temperature" ? 1 : 0;
    const number = (value) => this._number({ ...state, state: value }, digits);
    const low = points.reduce((a, b) => (b[1] < a[1] ? b : a));
    const high = points.reduce((a, b) => (b[1] > a[1] ? b : a));
    const range = Math.max(high[1] - low[1], MIN_RANGE[kind] ?? 1);
    const bottom = (high[1] + low[1] - range) / 2;
    const { width, height } = POPUP;
    const place = ([time, value]) =>
      `${(((time - start) / (end - start)) * width).toFixed(1)} ${((1 - (value - bottom) / range) * height).toFixed(1)}`;
    const line = points.map(place).join("L");
    const svg = (tag, attributes, ...children) => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
      node.append(...children);
      return node;
    };
    const left = place(points[0]).split(" ")[0];
    const right = place(points.at(-1)).split(" ")[0];
    const unit = state.attributes.unit_of_measurement ?? "";
    // The plot is averaged, but these are the real extremes
    const real = changes
      .map(([time, value]) => [Math.max(time, start), Number.parseFloat(value)])
      .filter(([, value]) => !Number.isNaN(value));
    const lowest = real.reduce((a, b) => (b[1] < a[1] ? b : a));
    const highest = real.reduce((a, b) => (b[1] > a[1] ? b : a));
    const extreme = (name, [time, value]) =>
      el("span", {}, `${name} `, el("b", {}, number(value)), ` ${this._time(time)}`);
    this._popup.replaceChildren(
      el("div", {}, el("b", {}, label), el("span", {}, `${POPUP_HOURS} h`)),
      svg(
        "svg",
        { height, viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "none", "aria-hidden": "true" },
        svg("path", { class: "area", d: `M${left} ${height + 4}L${line}L${right} ${height + 4}Z` }),
        svg("path", { class: "line", d: `M${line}` }),
      ),
      el("div", {}, extreme("Low", lowest), extreme("High", highest), el("span", {}, unit)),
    );
    const anchor = (button.isConnected ? button : this._card.querySelector(`[data-key="${CSS.escape(key)}"]`))
      ?.getBoundingClientRect();
    if (!anchor) return;
    const box = this._popup.getBoundingClientRect();
    const x = anchor.left + anchor.width / 2 - box.width / 2;
    const above = anchor.top - box.height - 8;
    this._popup.style.left = `${Math.max(8, Math.min(x, innerWidth - box.width - 8))}px`;
    this._popup.style.top = `${above > 8 ? above : anchor.bottom + 8}px`;
    this._popup.hidden = false;
  }

  /** Temperature or humidity, as high as the two lines next to it. */
  _big(entityId, className, digits) {
    const state = entityId && this._current(entityId);
    if (!state) return null;
    const button = this._button(
      entityId,
      className,
      { className: `big ${className} ${state.old ? "old" : ""}` },
      this._number(state, digits),
      el("small", {}, state.attributes.unit_of_measurement ?? ""),
    );
    const label = className === "temperature" ? "Temperature" : "Humidity";
    return this._plotOnHover(button, className, entityId, label);
  }

  /** An air quality value after its icon, or its name if the icon is not enough. The unit is in the plot and the dialog. */
  _stat(kind, entityId, crowded) {
    const state = this._current(entityId);
    const level = state.old ? undefined : airLevel(kind, state.state);
    const isNamed = kind === "rating" || (crowded && !OWN_ICON.includes(kind));
    const mark = level && Object.assign(icon("mdi:alert"), { className: level });
    const isRating = kind === "rating";
    const label = AIR_LABELS[kind];
    const value = isRating ? this._hass.formatEntityState(state) : this._number(state);
    const full = `${label}: ${value} ${state.attributes.unit_of_measurement ?? ""}`.trim();
    const button = this._button(
      entityId,
      "stat",
      {
        className: `stat ${level ? "alert" : state.old ? "old" : ""}`,
        "aria-label": full + (level ? " (warning)" : ""),
      },
      mark || null,
      isNamed ? null : this._icon(entityId, state.state),
      isRating ? `Air ${value.toLowerCase()}` : isNamed ? `${label} ${value}` : value,
    );
    return isRating ? button : this._plotOnHover(button, kind, entityId, label);
  }

  _room(room) {
    const { states } = this._hass;
    const openingId = room.entities.opening;
    const opening = states[openingId];
    const warmthId = room.entities.heating ?? room.entities.warming;
    const warmth = states[warmthId];
    const isOpen = opening?.state === "on";
    const warm = WARMTH[warmth?.state];
    const openIcon = room.icons?.open_icon;
    const roomIcon = room.icons?.icon || this._areaIcon(room);

    // Only what is going on. That a window is closed is worth a word when nothing else is.
    const words = [];
    if (opening && (isOpen || !warm)) {
      const since = isOpen && Date.parse(opening.attributes.opened_at);
      const text = this._hass.formatEntityState(opening) + (since ? ` ${this._time(since / 1000)}` : "");
      words.push(this._button(openingId, "opening", {}, text));
    }
    if (warm) words.push(this._button(warmthId, "warmth", {}, this._hass.formatEntityState(warmth)));

    const air = this._config.air ? room.air : {};
    const values = Object.keys(air).filter((kind) => kind !== "rating" && states[air[kind]]);
    // The rating is only worth a place when the air is bad and no single value explains it
    const explained = values.some((kind) => airLevel(kind, states[air[kind]].state));
    if (!explained && airLevel("rating", states[air.rating]?.state)) values.unshift("rating");
    const crowded = values.filter((kind) => !OWN_ICON.includes(kind) && kind !== "rating").length > 1;

    const badge = el(
      "span",
      { className: `badge ${isOpen ? "open" : (warm ?? "")}` },
      opening && this._icon(openingId, opening.state, (isOpen && openIcon) || roomIcon),
    );
    return el(
      "div",
      { className: "room" },
      opening ? this._button(openingId, "badge", { "aria-label": room.name }, badge) : badge,
      el("div", { className: "name", textContent: room.name }),
      el("div", { className: "state" }, ...words.flatMap((word, i) => (i ? [", ", word] : [word]))),
      values.length
        ? el("div", { className: `stats ${values.length > 3 ? "many" : ""}` }, ...values.map((kind) => this._stat(kind, air[kind], crowded)))
        : null,
      ...this._readings(room.sensors),
      this._config.timeline && opening ? this._scroll(this._roomBar(room, openingId, warmthId)) : null,
    );
  }

  _readings({ humidity, temperature }) {
    if (!this._config.readings) return [];
    return [this._big(humidity, "humidity", 0), this._big(temperature, "temperature", 1)];
  }

  /** Like a room, but with the weather instead of heating. */
  _outside(sensors) {
    const { temperature } = sensors;
    const end = Date.now() / 1000;
    const start = end - this._config.history * HOUR;
    const changes = this._history.get(temperature) ?? [];
    const unit = this._hass.states[temperature].attributes.unit_of_measurement;
    const directions = toDirections(changes, start, end, unit === "°F" ? 0.36 : 0.2);
    const last = directions.at(-1);
    const now = last && end - last[1] < 1 ? OUTSIDE[last[2]] : undefined;
    const name = this._config.outdoor_name || "Outside";
    const at = (time) => {
      const state = changes.findLast(([changed, value]) => changed <= time && !missing(value))?.[1];
      return state === undefined ? "–" : this._number({ state }, 1);
    };
    const spans = directions.map(([from, to, direction]) => ({
      from,
      to,
      id: temperature,
      color: OUTSIDE[direction].color,
      icon: () => icon(OUTSIDE[direction].icon),
      text: OUTSIDE[direction].text,
      detail: `, ${at(Math.max(from, changes[0]?.[0] ?? 0))} to ${at(to)} ${unit ?? ""}`,
    }));
    const badge = el(
      "span",
      { className: `badge ${now?.color ?? ""}` },
      icon(this._config.outdoor_icon || this._areaIcon({ sensors }) || "mdi:tree-outline"),
    );
    return el(
      "div",
      { className: "room" },
      this._button(temperature, "badge", { "aria-label": name }, badge),
      el("div", { className: "name", textContent: name }),
      el("div", { className: "state", textContent: changes.length ? (now?.text ?? "Steady") : "" }),
      ...this._readings(sensors),
      this._config.timeline ? this._scroll(this._bar(name, temperature, spans)) : null,
    );
  }

  _setHours(hours) {
    this._hours = Math.min(Math.max(hours, MIN_VIEW), this._config.history);
    this._card.style.setProperty("--length", `${(this._config.history / this._hours) * 100}%`);
  }

  _reset() {
    this._setHours(this._config.hours);
    this._back = 0;
  }

  /** Show fewer or more hours, while the time at a position on the screen stays there. */
  _zoom(factor, box, clientX) {
    const before = this._hours;
    this._setHours(before * factor);
    if (this._hours === before) return false;
    const { right, width } = box.getBoundingClientRect();
    const fromEnd = right - clientX;
    const back = ((this._back + fromEnd) * before) / this._hours - fromEnd;
    const furthest = width * (this._config.history / this._hours - 1);
    this._scrolled = Date.now();
    this._tip.hidden = true;
    this._card.querySelector(".axis")?.replaceWith(this._axis());
    this._scrollTo(Math.min(Math.max(back, 0), furthest));
    // Which icons fit has changed. This waits until the zooming ends.
    this._render();
    return true;
  }

  _addZoom(box) {
    box.addEventListener(
      "wheel",
      (event) => {
        const pinch = event.ctrlKey || event.metaKey;
        // Sideways scrolls through time
        if (!pinch && (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))) return;
        const now = Date.now();
        if (!pinch && now - (this._pageWheel ?? 0) < 400) {
          this._pageWheel = now;
          return;
        }
        const pixels = event.deltaY * (event.deltaMode ? 33 : 1);
        const delta = Math.max(-100, Math.min(100, pixels)) * (pinch ? 0.01 : 0.002);
        const zoomed = this._zoom(Math.exp(delta), box, event.clientX);
        if (zoomed) this._zoomed = now;
        // At the limit the page scrolls again, but only with a new movement
        if (zoomed || pinch || now - (this._zoomed ?? 0) < 400) {
          if (!zoomed) this._zoomed = now;
          event.preventDefault();
        }
      },
      { passive: false },
    );
    let distance;
    const measure = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    box.addEventListener(
      "touchstart",
      ({ touches }) => {
        if (touches.length !== 2) return;
        distance = measure(touches);
        this._dragging = true;
      },
      { passive: true },
    );
    box.addEventListener(
      "touchmove",
      (event) => {
        if (!distance || event.touches.length !== 2) return;
        if (event.cancelable) event.preventDefault();
        const [a, b] = event.touches;
        const next = Math.max(measure(event.touches), 1);
        this._zoom(distance / next, box, (a.clientX + b.clientX) / 2);
        distance = next;
      },
      { passive: false },
    );
    const stop = () => {
      if (!distance) return;
      distance = undefined;
      this._dragging = false;
      this._scrolled = Date.now();
    };
    box.addEventListener("touchend", stop);
    box.addEventListener("touchcancel", stop);
  }

  /** Lets the timeline scroll and zoom, together with those of the other rooms. */
  _scroll(content) {
    const box = el("div", { className: "scroll" }, content);
    this._addZoom(box);
    box.addEventListener("scroll", () => {
      const back = Math.abs(box.scrollLeft);
      if (Math.abs(back - this._back) < 1) return;
      this._scrolled = Date.now();
      this._tip.hidden = true;
      this._scrollTo(back, box);
    });
    // Touch and touchpads scroll by themselves, a mouse has to drag
    let from;
    let moved = false;
    box.addEventListener("pointerdown", (event) => {
      moved = false;
      if (event.pointerType === "mouse" && event.button === 0) {
        from = { x: event.clientX, left: box.scrollLeft };
      }
    });
    box.addEventListener("pointermove", (event) => {
      if (!from) return;
      const distance = event.clientX - from.x;
      if (!moved && Math.abs(distance) < 5) return;
      if (!moved) box.setPointerCapture(event.pointerId);
      moved = this._dragging = true;
      box.scrollLeft = from.left - distance;
      this._scrolled = Date.now();
      this._tip.hidden = true;
      this._scrollTo(Math.abs(box.scrollLeft), box);
    });
    const stop = () => {
      from = undefined;
      this._dragging = false;
    };
    box.addEventListener("pointerup", stop);
    box.addEventListener("pointercancel", stop);
    box.addEventListener("pointerleave", stop);
    // The end of dragging is not a click
    box.addEventListener("click", (event) => moved && event.stopPropagation(), { capture: true });
    return box;
  }

  _scrollTo(back, source) {
    this._back = back;
    const boxes = [...this._card.querySelectorAll(".scroll")];
    for (const box of boxes) {
      if (box !== source && Math.abs(box.scrollLeft) !== back) box.scrollLeft = -back;
    }
    const reset = this._card.querySelector(".reset");
    if (!reset) return;
    reset.hidden = back < 1 && this._hours === this._config.hours;
    // Hide the times that would be cut off
    const width = boxes.at(-1).clientWidth;
    const length = (width * this._config.history) / this._hours;
    const end = width - reset.offsetWidth;
    for (const label of this._card.querySelectorAll(".axis span")) {
      const x = label.dataset.position * length - (length - width - back);
      label.style.visibility = x < 17 || x > end - 17 ? "hidden" : "";
    }
  }

  _footer() {
    const reset = el(
      "button",
      { type: "button", className: "reset", hidden: true, "aria-label": "Reset the timeline" },
      icon("mdi:restore"),
      "Reset",
    );
    reset.addEventListener("click", () => {
      this._reset();
      this._scrolled = 0;
      this._render();
    });
    return el("div", { className: "footer" }, this._scroll(this._axis()), reset);
  }

  /** One bar for both: heating or warming, with open windows on top. */
  _roomBar(room, openingId, warmthId) {
    const end = Date.now() / 1000;
    const start = end - this._config.history * HOUR;
    const read = (id) => (id ? toSpans(this._history.get(id) ?? [], start, end) : []);
    const opening = read(openingId);
    const { open_icon: openIcon, heating_icon: heatingIcon } = room.icons ?? {};
    const toSpan = (id, color, chosen) => ([from, to, state]) => ({
      from,
      to,
      id,
      color: color ?? WARMTH[state],
      icon: () => this._icon(id, state, chosen),
      text: this._hass.formatEntityState(this._hass.states[id], state),
    });
    const spans = [
      ...read(warmthId).filter(([, , state]) => WARMTH[state]).map(toSpan(warmthId, undefined, heatingIcon)),
      ...opening.filter(([, , state]) => state === "on").map(toSpan(openingId, "open", openIcon)),
    ];
    const gaps = opening.filter(([from, to, state]) => missing(state) && to - from > 300);
    return this._bar(room.name, openingId, spans, gaps);
  }

  _bar(name, entityId, active, gaps = []) {
    const end = Date.now() / 1000;
    const length = this._config.history * HOUR;
    const start = end - length;
    const bar = this._button(entityId, "bar", {
      className: "bar",
      "aria-label": `${name}: ${this._config.history} h`,
    });
    const place = (from, to) => ({
      left: `${((from - start) / length) * 100}%`,
      width: `${((to - from) / length) * 100}%`,
    });
    for (const [from, to] of gaps) bar.append(el("span", { className: "gap", style: place(from, to) }));
    for (const { from, to, color, icon: makeIcon } of active) {
      const style = place(from, to);
      const isOpening = color === "open";
      // Keep an opening that has just begun inside the bar
      if (isOpening) style.left = `min(${style.left}, calc(100% - 18px))`;
      // The style sheet hides icons that do not fit, but do not even create the smallest
      const fits = isOpening || (to - from) / HOUR > this._hours / 50;
      bar.append(el("span", { className: `span ${color}`, style }, fits ? makeIcon() : null));
    }
    const find = (event) => {
      const box = bar.getBoundingClientRect();
      const time = start + ((event.clientX - box.left) / box.width) * length;
      // Short spans are hard to hit, so accept a few pixels around them
      const slack = (4 / box.width) * length;
      return active.findLast(({ from, to }) => time >= from - slack && time <= to + slack);
    };
    bar.addEventListener("pointermove", (event) => {
      const span = find(event);
      if (!span) {
        this._tip.hidden = true;
        return;
      }
      const { from, to, text, detail = "" } = span;
      const until = end - to < 1 ? "" : this._time(to);
      this._showTip(
        event,
        bar.getBoundingClientRect(),
        `${text} ${this._day(from)}${this._time(from)}–${until}${detail}`,
      );
    });
    bar.addEventListener("pointerleave", () => {
      this._tip.hidden = true;
    });
    // Open the dialog of what was selected, before the default of the button
    bar.addEventListener(
      "click",
      (event) => {
        const span = event.detail ? find(event) : undefined;
        if (!span) return;
        event.stopImmediatePropagation();
        this._moreInfo(span.id);
      },
      { capture: true },
    );
    return bar;
  }

  _showTip(event, box, text) {
    this._tip.hidden = false;
    this._tip.textContent = text;
    const half = this._tip.offsetWidth / 2 + 4;
    this._tip.style.left = `${Math.min(Math.max(event.clientX, half), innerWidth - half)}px`;
    this._tip.style.top = `${box.top - 6}px`;
  }

  /** The weekday of a time, unless it is today. */
  _day(seconds, always = false) {
    const date = new Date(seconds * 1000);
    if (!always && date.toDateString() === new Date().toDateString()) return "";
    return `${date.toLocaleDateString(this._hass.locale?.language, { weekday: "short" })} `;
  }

  _axis() {
    const { history } = this._config;
    const end = Date.now() / 1000;
    const start = end - history * HOUR;
    const step = [0.25, 0.5, 1, 2, 3, 6, 12, 24].find((size) => this._hours / size <= 5) ?? 48;
    const axis = el("div", { className: "axis", "aria-hidden": "true" });
    const tick = new Date(start * 1000);
    tick.setHours(0, 0, 0, 0);
    for (; tick / 1000 < end; tick.setMinutes(tick.getMinutes() + step * 60)) {
      const time = tick / 1000;
      if (time < start) continue;
      const position = (time - start) / (end - start);
      const isMidnight = !tick.getHours() && !tick.getMinutes();
      const label = el("span", {
        style: { left: `${position * 100}%` },
        textContent: isMidnight ? this._day(time, true).trim() : this._time(time),
      });
      label.dataset.position = position;
      axis.append(label);
    }
    return axis;
  }
}

if (!customElements.get("climsense-card")) {
  customElements.define("climsense-card", ClimsenseCard);
  window.customCards = window.customCards ?? [];
  window.customCards.push({
    type: "climsense-card",
    name: "Climate Sense",
    description: "Open windows and heating of your rooms, now and in the past hours.",
    preview: true,
    documentationURL: "https://github.com/MysteriousWolf/climsense#dashboard-card",
    getEntitySuggestion: (hass, entityId) => {
      const entity = hass.entities?.[entityId];
      if (entity?.platform !== "climsense" || !entity.device_id) return null;
      return { config: { type: "custom:climsense-card", rooms: [{ device: entity.device_id }] } };
    },
  });
}
