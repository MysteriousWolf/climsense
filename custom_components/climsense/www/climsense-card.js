/**
 * Climate Sense card: every room with its readings, what is open or heating now,
 * and a timeline of the past hours.
 */
// Colors by state of the heating or warming sensor. The icons come from Home Assistant.
const WARMTH = { on: "heat", house: "heat", sun: "sun" };
const COLOR_OPTIONS = { open_color: "--open", heating_color: "--heat", sun_color: "--sun" };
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
    --high: var(--warning-color, #ffa600);
    --bad: var(--error-color, #db4437);
  }
  ha-card { height: 100%; box-sizing: border-box; overflow: hidden; padding: 12px 16px; container-type: inline-size; }
  h2 { margin: 0 0 12px; font-size: var(--ha-font-size-l, 16px); font-weight: 500; }
  .room {
    display: grid; grid-template-columns: 36px minmax(0, 1fr) auto auto auto;
    column-gap: 12px; align-items: start;
  }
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
  .high { color: var(--high); }
  .bad { color: var(--bad); }
  .name, .state { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name { font-size: 14px; line-height: 20px; font-weight: 500; }
  .state, .caption { font-size: 12px; line-height: 16px; color: var(--secondary-text-color); }
  .stats { display: flex; column-gap: 12px; margin-inline-end: 4px; }
  /* Too many to fit next to the name */
  .stats.many { grid-row: 2; grid-column: 2 / -1; flex-wrap: wrap; }
  /* The same two lines as the name and state */
  .stat { display: flex; flex-direction: column; align-items: flex-end; font-variant-numeric: tabular-nums; }
  .stat .value { font-size: 14px; line-height: 20px; color: var(--primary-text-color); }
  .caption { display: flex; align-items: center; gap: 3px; --mdc-icon-size: 12px; }
  .big { display: flex; font-size: 36px; line-height: 36px; letter-spacing: -1px; font-variant-numeric: tabular-nums; }
  .big small { font-size: 14px; line-height: 18px; letter-spacing: 0; margin-inline-start: 2px;
    color: var(--secondary-text-color); }
  .humidity { grid-column: 4; color: var(--secondary-text-color); }
  .temperature { grid-column: 5; }
  .old { opacity: 0.5; }
  @container (max-width: 400px) {
    .big { font-size: 30px; }
    .big small { line-height: 24px; }
    .stats { grid-row: 2; grid-column: 2 / -1; }
    .stat { flex-direction: row-reverse; align-items: center; gap: 4px; }
    .stat .value, .caption { font-size: 12px; line-height: 18px; }
  }
  @container (max-width: 300px) {
    .room { column-gap: 8px; }
    .big { font-size: 24px; }
    .big small { font-size: 12px; line-height: 27px; }
  }
  .bar {
    grid-column: 1 / -1; display: block; width: 100%; height: 18px; margin-top: 8px;
    position: relative; border-radius: 5px; overflow: hidden;
  }
  .bar::before {
    content: ""; position: absolute; inset: 0; background: var(--primary-text-color); opacity: 0.07;
  }
  .span {
    position: absolute; top: 0; bottom: 0; min-width: 2px; background: currentColor;
    display: flex; align-items: center; justify-content: center; overflow: hidden; --mdc-icon-size: 14px;
    container-type: inline-size;
  }
  /* Openings are short but matter most, so they are always wide enough for their icon */
  .span.open { min-width: 18px; }
  @container (max-width: 15px) {
    .span > * { display: none; }
  }
  /* Heating is normal, an open window is what should catch the eye */
  .span.heat { background: color-mix(in srgb, var(--heat) 75%, var(--card-background-color, #fff)); }
  .span > * { color: #fff; }
  .gap {
    position: absolute; top: 0; bottom: 0; opacity: 0.3;
    background: repeating-linear-gradient(135deg, var(--secondary-text-color) 0 1px, transparent 1px 5px);
  }
  .axis { position: relative; height: 14px; margin-top: 4px; font-size: 11px;
    color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
  .axis span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
  .message { color: var(--secondary-text-color); }
  .tip {
    position: fixed; z-index: 10; pointer-events: none; padding: 4px 8px; border-radius: 6px;
    font-size: 12px; white-space: nowrap; transform: translate(-50%, -100%);
    background: var(--primary-text-color); color: var(--card-background-color, #fff);
  }
  .tip[hidden] { display: none; }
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
    this._card = el("ha-card");
    this.shadowRoot.append(el("style", { textContent: STYLE }), this._card, this._tip);
    this._history = new Map();
    this._last = new Map();
  }

  static getStubConfig() {
    return { hours: 12 };
  }

  static getConfigForm() {
    const labels = {
      title: "Title",
      rooms: "Rooms",
      hours: "Hours to show",
      timeline: "Show timeline",
      readings: "Show temperature and humidity",
      air: "Show air quality",
      colors: "Colors",
      open_color: "Open",
      heating_color: "Heating",
      sun_color: "Sun",
    };
    const helpers = {
      rooms:
        "Leave empty to show all rooms. Icons are those of the entities, unless you choose others here.",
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
        flag("readings"),
        flag("air"),
        flag("timeline"),
        { name: "hours", default: 12, selector: { number: { min: 1, max: 72, mode: "box" } } },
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
    if (!Array.isArray(config.rooms ?? config.devices ?? [])) {
      throw new Error("rooms has to be a list");
    }
    for (const [option, variable] of Object.entries(COLOR_OPTIONS)) {
      if (config[option]) this.style.setProperty(variable, cssColor(config[option]));
      else this.style.removeProperty(variable);
    }
    this._config = { readings: true, air: true, timeline: true, ...config, hours };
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
    this._timer = setInterval(() => this._render(), 60000);
    if (this._hass) this._loadRooms();
    this._shown = undefined;
    this._update();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    this._unsubscribe();
  }

  getCardSize() {
    return 1 + (this._visibleRooms().length || 1) * (this._config?.timeline ? 2 : 1);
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
    const key = JSON.stringify([ids, this._config.hours]);
    if (!this.isConnected || key === this._streamKey) return;
    this._unsubscribe();
    this._streamKey = key;
    if (!ids.length) return;
    const start = new Date(Date.now() - this._config.hours * HOUR * 1000);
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
    const oldest = Date.now() / 1000 - this._config.hours * HOUR;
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
    this._tip.hidden = true;
    const rooms = this._visibleRooms();
    // Keep keyboard focus, as the content is replaced
    const focused = this.shadowRoot.activeElement?.dataset.key;
    const content = [];
    if (this._config.title) content.push(el("h2", { textContent: this._config.title }));
    if (rooms.length) {
      content.push(...rooms.map((room) => this._room(room)));
      if (this._config.timeline) content.push(this._axis());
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
    if (focused) this._card.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  }

  _button(entityId, key, props, ...children) {
    const button = el("button", { type: "button", ...props }, ...children);
    button.dataset.key = `${key}:${entityId}`;
    button.addEventListener("click", () => this._moreInfo(entityId));
    return button;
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

  /** Temperature or humidity, as high as the two lines next to it. */
  _big(entityId, className, digits) {
    const state = this._current(entityId);
    if (!state) return null;
    return this._button(
      entityId,
      className,
      { className: `big ${className} ${state.old ? "old" : ""}` },
      this._number(state, digits),
      el("small", {}, state.attributes.unit_of_measurement ?? ""),
    );
  }

  /** An air quality value above its name. The unit is in the tooltip and the dialog. */
  _stat(kind, entityId) {
    const state = this._current(entityId);
    const level = state.old ? undefined : airLevel(kind, state.state);
    const mark = level && Object.assign(icon("mdi:alert"), { className: level });
    const isRating = kind === "rating";
    const label = AIR_LABELS[kind];
    const value = isRating ? this._hass.formatEntityState(state) : this._number(state);
    const full = `${label}: ${value} ${state.attributes.unit_of_measurement ?? ""}`.trim();
    return this._button(
      entityId,
      "stat",
      {
        className: `stat ${state.old ? "old" : ""}`,
        title: full,
        "aria-label": full + (level ? " (warning)" : ""),
      },
      el("span", { className: "value" }, value),
      el("span", { className: "caption" }, mark || null, isRating ? "Air" : label),
    );
  }

  _room(room) {
    const { states } = this._hass;
    const openingId = room.entities.opening;
    const opening = states[openingId];
    const warmthId = room.entities.heating ?? room.entities.warming;
    const warmth = states[warmthId];
    const isOpen = opening?.state === "on";
    const warm = WARMTH[warmth?.state];
    const { icon: closedIcon, open_icon: openIcon } = room.icons ?? {};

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
    const { humidity, temperature } = this._config.readings ? room.sensors : {};

    const badge = el(
      "span",
      { className: `badge ${isOpen ? "open" : (warm ?? "")}` },
      opening && this._icon(openingId, opening.state, (isOpen && openIcon) || closedIcon),
    );
    return el(
      "div",
      { className: "room" },
      opening ? this._button(openingId, "badge", { "aria-label": room.name }, badge) : badge,
      el(
        "div",
        {},
        el("div", { className: "name", textContent: room.name }),
        el("div", { className: "state" }, ...words.flatMap((word, i) => (i ? [", ", word] : [word]))),
      ),
      values.length
        ? el("div", { className: `stats ${values.length > 3 ? "many" : ""}` }, ...values.map((kind) => this._stat(kind, air[kind])))
        : null,
      this._big(humidity, "humidity", 0),
      this._big(temperature, "temperature", 1),
      this._config.timeline && opening ? this._bar(room, openingId, warmthId) : null,
    );
  }

  /** One bar for both: heating or warming, with open windows on top. */
  _bar(room, openingId, warmthId) {
    const end = Date.now() / 1000;
    const length = this._config.hours * HOUR;
    const start = end - length;
    const read = (id) =>
      id ? toSpans(this._history.get(id) ?? [], start, end).map((span) => [...span, id]) : [];
    const opening = read(openingId);
    const active = [
      ...read(warmthId).filter(([, , state]) => WARMTH[state]),
      ...opening.filter(([, , state]) => state === "on"),
    ];
    const bar = this._button(openingId, "bar", {
      className: "bar",
      "aria-label": `${room.name}: ${this._config.hours} h`,
    });
    const place = ([from, to]) => ({
      left: `${((from - start) / length) * 100}%`,
      width: `${((to - from) / length) * 100}%`,
    });
    for (const span of opening.filter(([from, to, state]) => missing(state) && to - from > 300)) {
      bar.append(el("span", { className: "gap", style: place(span) }));
    }
    for (const span of active) {
      const [, , state, id] = span;
      const isOpening = id === openingId;
      const color = isOpening ? "open" : WARMTH[state];
      const { icon: closedIcon, open_icon: openIcon, heating_icon: heatingIcon } = room.icons ?? {};
      const chosen = isOpening ? openIcon || closedIcon : heatingIcon;
      const style = place(span);
      // Keep an opening that has just begun inside the bar
      if (isOpening) style.left = `min(${style.left}, calc(100% - 18px))`;
      bar.append(el("span", { className: `span ${color}`, style }, this._icon(id, state, chosen)));
    }
    const find = (event) => {
      const box = bar.getBoundingClientRect();
      const time = start + ((event.clientX - box.left) / box.width) * length;
      // Short spans are hard to hit, so accept a few pixels around them
      const slack = (4 / box.width) * length;
      return active.findLast(([from, to]) => time >= from - slack && time <= to + slack);
    };
    bar.addEventListener("pointermove", (event) => {
      const span = find(event);
      if (!span) {
        this._tip.hidden = true;
        return;
      }
      const [from, to, state, id] = span;
      const until = end - to < 1 ? "" : this._time(to);
      const text = `${this._hass.formatEntityState(this._hass.states[id], state)} ${this._time(from)}–${until}`;
      this._showTip(event, bar.getBoundingClientRect(), text);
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
        this._moreInfo(span[3]);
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

  _axis() {
    const { hours } = this._config;
    const end = Date.now() / 1000;
    const start = end - hours * HOUR;
    const step = [1, 2, 3, 6, 12, 24].find((size) => hours / size <= 5);
    const axis = el("div", { className: "axis", "aria-hidden": "true" });
    const tick = new Date(start * 1000);
    tick.setMinutes(0, 0, 0);
    for (; tick / 1000 <= end; tick.setHours(tick.getHours() + 1)) {
      const position = (tick / 1000 - start) / (hours * HOUR);
      // Leave out labels that would stick out of the card
      if (tick.getHours() % step || position < 0.05 || position > 0.95) continue;
      axis.append(el("span", { style: { left: `${position * 100}%` }, textContent: this._time(tick / 1000) }));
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
