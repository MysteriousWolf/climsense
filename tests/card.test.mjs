// Tests of the dashboard card that need no browser. Run with: node --test tests/
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

globalThis.HTMLElement = class {};
globalThis.window = {};
globalThis.customElements = { get: () => undefined, define() {} };
const file = new URL("../custom_components/climsense/www/climsense-card.js", import.meta.url);
const source = await readFile(file, "utf8");
const { airLevel, roomOptions, toDirections, toSpans, toTrend } = await import(`data:text/javascript,${encodeURIComponent(source)}`);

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
  assert.deepEqual(card.getEntitySuggestion(hass, "a").config.rooms, [{ device: "d" }]);
  assert.equal(card.getEntitySuggestion(hass, "b"), null);
});

test("warns about bad air only", () => {
  assert.equal(airLevel("co2", "800"), undefined);
  assert.equal(airLevel("co2", "1200"), "high");
  assert.equal(airLevel("co2", "2400"), "bad");
  assert.equal(airLevel("rating", "fair"), undefined);
  assert.equal(airLevel("rating", "very_poor"), "bad");
  assert.equal(airLevel("radon", "5000"), undefined);
});

test("reads rooms, and the devices option of 26.1", () => {
  const room = { device: "a", icon: "mdi:sofa" };
  assert.deepEqual(roomOptions({ rooms: [room] }), [room]);
  assert.deepEqual(roomOptions({ devices: ["a"] }), [{ device: "a" }]);
  assert.deepEqual(roomOptions({}), []);
});

test("averages a plot and leaves out gaps", () => {
  const changes = [[-5, "10"], [12, "20"], [14, "40"], [20, "unavailable"], [30, "8"]];
  assert.deepEqual(toTrend(changes, 0, 40, 4), [[5, 10], [15, 30], [35, 8]]);
});

test("tells when it got warmer or colder outside", () => {
  const hour = 3600;
  // Steady for 3 hours, 6 degrees warmer in 3 hours, steady, then 4 degrees colder in 4 hours
  const at = (h) => (h < 3 ? 5 : h < 6 ? 5 + (h - 3) * 2 : h < 9 ? 11 : 11 - (h - 9));
  const changes = Array.from({ length: 13 * 12 }, (_, i) => [i * 300, String(at(i / 12))]);
  const spans = toDirections(changes, 0, 13 * hour);
  assert.deepEqual(spans.map(([, , direction]) => direction), ["warmer", "colder"]);
  const near = (time, hours) => assert.ok(Math.abs(time / hour - hours) <= 1, `${time / hour} is not ${hours}`);
  near(spans[0][0], 3);
  near(spans[0][1], 6);
  near(spans[1][0], 9);
  assert.equal(spans[1][1], 13 * hour);
  // Noise and too little history say nothing
  const noise = changes.map(([time], i) => [time, String(5 + (i % 2) / 5)]);
  assert.deepEqual(toDirections(noise, 0, 13 * hour), []);
  assert.deepEqual(toDirections([[0, "5"]], 0, 13 * hour), []);
  assert.deepEqual(toDirections([], 0, 13 * hour), []);
});
