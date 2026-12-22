// Tests of the dashboard card that need no browser. Run with: node --test tests/
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

globalThis.HTMLElement = class {};
globalThis.window = {};
globalThis.customElements = { get: () => undefined, define() {} };
const file = new URL("../custom_components/climsense/www/climsense-card.js", import.meta.url);
const source = await readFile(file, "utf8");
const { toSpans } = await import(`data:text/javascript,${encodeURIComponent(source)}`);

test("clips history to the shown time and joins equal states", () => {
  const changes = [[0, "off"], [50, "on"], [60, "on"], [80, "off"], [200, "on"]];
  assert.deepEqual(toSpans(changes, 40, 100), [[40, 50, "off"], [50, 80, "on"], [80, 100, "off"]]);
});

test("the last state lasts until now", () => {
  assert.deepEqual(toSpans([[10, "on"]], 0, 100), [[10, 100, "on"]]);
  assert.deepEqual(toSpans([], 0, 100), []);
});

test("registers the card for its own entities only", () => {
  const [card] = window.customCards;
  const hass = { entities: { a: { platform: "climsense", device_id: "d" }, b: { platform: "x" } } };
  assert.deepEqual(card.getEntitySuggestion(hass, "a").config.devices, ["d"]);
  assert.equal(card.getEntitySuggestion(hass, "b"), null);
});
