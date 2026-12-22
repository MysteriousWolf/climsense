/**
 * Climate Sense card: every room with its readings, what is open or heating now,
 * and a timeline of the past hours.
 */
const ICONS = {
  window: ["mdi:window-closed-variant", "mdi:window-open-variant"],
  door: ["mdi:door-closed", "mdi:door-open"],
};
const WARMTH = {
  on: ["heat", "mdi:radiator"],
  house: ["heat", "mdi:home-thermometer-outline"],
  sun: ["sun", "mdi:white-balance-sunny"],
};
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
  .room + .room { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--divider-color, #8883); }
  .head { display: flex; align-items: center; gap: 12px; }
  button {
    font: inherit; color: inherit; background: none; border: 0; padding: 0;
    cursor: pointer; text-align: start; border-radius: 8px;
  }
  button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .badge {
    flex: none; width: 36px; height: 36px; border-radius: 50%;
    display: grid; place-items: center; position: relative;
    color: var(--secondary-text-color); --mdc-icon-size: 22px;
  }
  .badge::before {
    content: ""; position: absolute; inset: 0; border-radius: 50%;
    background: currentColor; opacity: 0.14;
  }
  .open { color: var(--open); }
  .heat { color: var(--heat); }
  .sun { color: var(--sun); }
  .main { flex: 1; min-width: 0; }
  .name, .state { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name { font-weight: 500; line-height: 20px; }
  .state { font-size: 12px; line-height: 16px; color: var(--secondary-text-color); }
  .state ha-icon { --mdc-icon-size: 14px; vertical-align: middle; margin-top: -2px; }
  .readings { display: flex; align-items: baseline; gap: 10px; font-size: 12px; white-space: nowrap;
    color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
  .readings .temperature { font-size: 18px; color: var(--primary-text-color); }
  @container (max-width: 400px) {
    .readings { flex-direction: column-reverse; align-items: flex-end; gap: 0; line-height: 16px; }
    .readings .temperature { line-height: 20px; }
  }
  .air { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 4px; }
  .tile { display: flex; flex-direction: column; justify-content: flex-start; align-items: stretch;
    flex: 1 1 80px; min-width: min-content; position: relative; overflow: hidden; padding: 6px 10px 8px; min-height: 56px; box-sizing: border-box; }
  .tile::before {
    content: ""; position: absolute; inset: 0; border-radius: 8px;
    background: var(--primary-text-color); opacity: 0.05;
  }
  .tile.high { color: var(--high); }
  .tile.bad { color: var(--bad); }
  .tile.high::before, .tile.bad::before { background: currentColor; opacity: 0.16; }
  .label, .value { display: flex; align-items: center; gap: 4px; position: relative; white-space: nowrap; }
  .label { font-size: 11px; line-height: 16px; color: var(--secondary-text-color); }
  .label ha-icon { --mdc-icon-size: 14px; margin-inline-start: auto; }
  .value { font-size: 15px; line-height: 20px; font-weight: 500; color: var(--primary-text-color);
    font-variant-numeric: tabular-nums; }
  .tile > svg { position: absolute; left: 0; bottom: 0; width: 100%; height: 22px; opacity: 0.55; color: var(--secondary-text-color); }
  .tile.high > svg, .tile.bad > svg { color: inherit; }
  .tile > svg path { fill: none; stroke: currentColor; stroke-width: 1.5; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
  .tile:has(> svg) { padding-bottom: 24px; }
  .high { color: var(--high); }
  .bad { color: var(--bad); }
  .lane { display: flex; align-items: center; gap: 8px; width: 100%; padding: 3px 0; }
  .room .lane:first-of-type { margin-top: 6px; }
  .lane ha-icon { flex: none; --mdc-icon-size: 14px; color: var(--secondary-text-color); }
  .track { flex: 1; height: 10px; position: relative; border-radius: 4px; overflow: hidden; }
  .track::before {
    content: ""; position: absolute; inset: 0; background: var(--primary-text-color); opacity: 0.08;
  }
  .span { position: absolute; top: 0; bottom: 0; min-width: 2px; background: currentColor; border-radius: 2px; }
  .gap {
    position: absolute; top: 0; bottom: 0; opacity: 0.3;
    background: repeating-linear-gradient(135deg, var(--secondary-text-color) 0 1px, transparent 1px 5px);
  }
  .axis { position: relative; height: 14px; margin: 2px 0 0 22px; font-size: 11px;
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
    if (key in node && !key.includes("-")) node[key] = value;
    else node.setAttribute(key, value);
  }
  Object.assign(node.style, style);
  node.append(...children.filter((child) => child != null));
  return node;
};
const icon = (name) => el("ha-icon", { icon: name, "aria-hidden": "true" });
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

/** Average numeric changes into evenly spaced [time, value] points for a trend line. */
export const toTrend = (changes, start, end, count = 48) => {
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

class ClimsenseCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tip = el("div", { className: "tip", hidden: true });
    this._card = el("ha-card");
    this.shadowRoot.append(el("style", { textContent: STYLE }), this._card, this._tip);
    this._history = new Map();
  }

  static getStubConfig() {
    return { hours: 12 };
  }

  static getConfigForm() {
    const labels = {
      title: "Title",
      devices: "Rooms",
      hours: "Hours to show",
      timeline: "Show timeline",
      readings: "Show temperature and humidity",
      air: "Show air quality",
    };
    return {
      schema: [
        { name: "title", selector: { text: {} } },
        {
          name: "devices",
          selector: { device: { multiple: true, filter: { integration: "climsense" } } },
        },
        { name: "readings", default: true, selector: { boolean: {} } },
        { name: "air", default: true, selector: { boolean: {} } },
        { name: "timeline", default: true, selector: { boolean: {} } },
        { name: "hours", default: 12, selector: { number: { min: 1, max: 72, mode: "box" } } },
      ],
      computeLabel: (field) => labels[field.name],
      computeHelper: (field) =>
        field.name === "devices" ? "Leave empty to show all rooms." : undefined,
    };
  }

  setConfig(config) {
    const hours = Number(config.hours ?? 12);
    if (!(hours >= 1 && hours <= 72)) throw new Error("hours has to be between 1 and 72");
    if (config.devices != null && !Array.isArray(config.devices)) {
      throw new Error("devices has to be a list");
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
    const devices = this._config?.devices;
    if (!devices?.length) return rooms;
    return devices.map((id) => rooms.find((room) => room.device_id === id)).filter(Boolean);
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
    this._render();
  }

  _lanes(room) {
    const { opening, heating, warming } = room.entities;
    return [opening, heating ?? warming].filter((id) => id && this._hass.states[id]);
  }

  async _subscribe() {
    const { air, timeline } = this._config;
    const ids = this._visibleRooms().flatMap((room) => [
      ...(timeline ? this._lanes(room) : []),
      ...(air ? Object.keys(room.air).filter((k) => k !== "rating").map((k) => room.air[k]) : []),
    ]);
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

  _kind(entityId) {
    const kind = this._hass.states[entityId]?.attributes.device_class;
    return ICONS[kind] ?? ICONS.window;
  }

  _room(room) {
    const { states } = this._hass;
    const format = (state) => this._hass.formatEntityState(state);
    const openingId = room.entities.opening;
    const opening = states[openingId];
    const warmth = states[room.entities.heating ?? room.entities.warming];
    const isOpen = opening?.state === "on";
    const [warmClass, warmIcon] = WARMTH[warmth?.state] ?? [];

    const status = el("span", { className: "state" }, opening ? format(opening) : "–");
    const since = Date.parse(opening?.attributes.opened_at);
    if (isOpen && since) status.append(` · ${this._time(since / 1000)}`);
    const air = this._config.air
      ? Object.entries(room.air).filter(([, id]) => states[id] && !missing(states[id].state))
      : [];
    const level = (kind, id) => airLevel(kind, states[id].state);
    // Name the cause, and the overall rating only when nothing else explains it
    const warnings = air.filter(([kind, id]) => level(kind, id));
    const causes = warnings.filter(([kind]) => kind !== "rating");
    if (warnings.length) {
      const mark = icon("mdi:alert");
      mark.className = warnings.some(([kind, id]) => level(kind, id) === "bad") ? "bad" : "high";
      const [[, rating]] = warnings;
      const text = causes.length
        ? `High ${causes.map(([kind]) => AIR_LABELS[kind]).join(", ")}`
        : `${AIR_LABELS.rating}: ${format(states[rating])}`;
      status.append(" · ", mark, ` ${text}`);
    }
    if (warmClass) {
      const mark = icon(warmIcon);
      mark.className = warmClass;
      status.append(" · ", mark, ` ${format(warmth)}`);
    }
    const headContent = [
      el("span", { className: `badge ${isOpen ? "open" : ""}` }, icon(this._kind(openingId)[+isOpen])),
      el("span", { className: "main" }, el("span", { className: "name", textContent: room.name }), status),
    ];
    const head = opening
      ? this._button(openingId, "head", { className: "head main" }, ...headContent)
      : el("div", { className: "head main" }, ...headContent);

    const readings = el("div", { className: "readings" });
    if (this._config.readings) {
      for (const key of ["humidity", "temperature"]) {
        const state = states[room.sensors[key]];
        if (!state || missing(state.state)) continue;
        readings.append(this._button(room.sensors[key], "reading", { className: key }, format(state)));
      }
    }
    return el(
      "div",
      { className: "room" },
      el("div", { className: "head" }, head, readings),
      air.length
        ? el("div", { className: "air" }, ...air.map(([kind, id]) => this._tile(kind, id, level(kind, id))))
        : null,
      ...(this._config.timeline ? this._lanes(room).map((id) => this._lane(room, id)) : []),
    );
  }

  _tile(kind, entityId, level) {
    const state = this._hass.states[entityId];
    const value = this._hass.formatEntityState(state);
    const tile = this._button(
      entityId,
      "air",
      { className: `tile ${level ?? ""}`, "aria-label": `${AIR_LABELS[kind]}: ${value}${level ? ", high" : ""}` },
      el("span", { className: "label" }, AIR_LABELS[kind], level ? Object.assign(icon("mdi:alert"), { className: level }) : null),
      el("span", { className: "value" }, value),
    );
    const end = Date.now() / 1000;
    const start = end - this._config.hours * HOUR;
    const trend = kind === "rating" ? [] : toTrend(this._history.get(entityId) ?? [], start, end);
    if (trend.length < 2) return tile;

    const values = trend.map(([, v]) => v);
    const low = Math.min(...values);
    // A steady value should look steady, so noise does not fill the height
    const range = Math.max(Math.max(...values) - low, Math.abs(low) * 0.25, 1);
    const line = trend
      .map(([time, v]) => `${(((time - start) / (end - start)) * 100).toFixed(1)} ${(20 - ((v - low) / range) * 18).toFixed(1)}`)
      .join("L");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 22");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `M${line}`);
    svg.append(path);
    tile.append(svg);
    tile.addEventListener("pointermove", (event) => {
      const box = tile.getBoundingClientRect();
      const time = start + ((event.clientX - box.left) / box.width) * (end - start);
      const [at, v] = trend.reduce((a, b) => (Math.abs(b[0] - time) < Math.abs(a[0] - time) ? b : a));
      const digits = Math.abs(v) < 10 ? 1 : 0;
      this._showTip(event, box, `${this._hass.formatEntityState(state, v.toFixed(digits))} · ${this._time(at)}`);
    });
    tile.addEventListener("pointerleave", () => {
      this._tip.hidden = true;
    });
    return tile;
  }

  _showTip(event, box, text) {
    this._tip.hidden = false;
    this._tip.textContent = text;
    const half = this._tip.offsetWidth / 2 + 4;
    this._tip.style.left = `${Math.min(Math.max(event.clientX, half), innerWidth - half)}px`;
    this._tip.style.top = `${box.top - 6}px`;
  }

  _lane(room, entityId) {
    const isOpening = entityId === room.entities.opening;
    const end = Date.now() / 1000;
    const length = this._config.hours * HOUR;
    const start = end - length;
    const state = this._hass.states[entityId];
    const spans = toSpans(this._history.get(entityId) ?? [], start, end);
    const track = el("span", { className: "track" });
    for (const [from, to, value] of spans) {
      const color = isOpening ? value === "on" && "open" : WARMTH[value]?.[0];
      if (!color && !missing(value)) continue;
      track.append(
        el("span", {
          className: color ? `span ${color}` : "gap",
          style: { left: `${((from - start) / length) * 100}%`, width: `${((to - from) / length) * 100}%` },
        }),
      );
    }
    const name = state.attributes.friendly_name ?? entityId;
    const lane = this._button(
      entityId,
      "lane",
      { className: "lane", "aria-label": `${name}: ${this._hass.formatEntityState(state)}` },
      icon(isOpening ? this._kind(entityId)[0] : room.entities.heating ? "mdi:radiator" : "mdi:sun-thermometer-outline"),
      track,
    );
    lane.addEventListener("pointermove", (event) => {
      const box = track.getBoundingClientRect();
      const time = start + ((event.clientX - box.left) / box.width) * length;
      // Short spans are hard to hit, so accept a few pixels around them
      const slack = (4 / box.width) * length;
      const hit = (span) => time >= span[0] - slack && time <= span[1] + slack;
      const quiet = (span) => span[2] === "off" || span[2] === "idle";
      const span = spans.find((s) => !quiet(s) && hit(s)) ?? spans.find(hit);
      if (!span) {
        this._tip.hidden = true;
        return;
      }
      const until = end - span[1] < 1 ? "" : this._time(span[1]);
      const text = `${this._hass.formatEntityState(state, span[2])} · ${this._time(span[0])}–${until}`;
      this._showTip(event, box, text);
    });
    lane.addEventListener("pointerleave", () => {
      this._tip.hidden = true;
    });
    return lane;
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
      return { config: { type: "custom:climsense-card", devices: [entity.device_id] } };
    },
  });
}
