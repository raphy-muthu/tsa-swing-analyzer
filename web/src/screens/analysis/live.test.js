// Tests for the lines and live numbers over the swing video. Run: cd web && npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { analyzePose } from "../../engine/analyze.js";
import { fillNans, mirror } from "../../engine/data.js";
import { RANGES } from "../../engine/practice.js";
import { bodyAt, liveNumbers, signed } from "./live.js";

const SW = JSON.parse(
  readFileSync(new URL("../../engine/__fixtures__/swing_img1384.json", import.meta.url), "utf8"),
);
const px = fillNans(SW.px.map((f) => f.map((q) => (q[0] == null ? [NaN, NaN] : q))));
const H = 1000;
const trackOf = (frames) => ({
  size: [SW.W, H],
  ms: SW.ts,
  points: frames.map((p) => p.flatMap(([x, y]) => [x / SW.W, y / H])),
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test("at the scored moments the live numbers are the scored ones, right- or left-handed", () => {
  const { events: e, metrics: m } = analyzePose({ px, ts: SW.ts, W: SW.W, ranges: RANGES });
  for (const lefty of [false, true]) {
    const track = trackOf(lefty ? mirror(px, SW.W) : px);
    const at = (k) => bodyAt(track, SW.ts[e[k]]);
    const now = (k) =>
      Object.fromEntries(liveNumbers(track, at("address"), at(k), lefty).map((n) => [n.key, n]));
    near(now("address").spine.value, m.hip_bend);
    near(now("address").knee.value, m.knee_bend);
    near(now("address").hips.value, 0);
    near(now("top").spine.since, m.spine_change_top);
    near(now("top").knee.since, m.trail_knee_change_top);
    near(now("impact").spine.since, m.spine_change_impact);
    near(now("impact").hips.value, m.early_extension);
    near(now("impact").head.value, m.head_rise_impact);
  }
});

test("between two frames the body is in between, and outside the video part that was read there is none", () => {
  const flat = (v) => Array(66).fill(v);
  const track = { size: [100, 100], ms: [100, 120, 200], points: [flat(0), flat(0.2), flat(1)] };
  near(bodyAt(track, 110)[5][0], 10);
  near(bodyAt(track, 160)[32][1], 60);
  near(bodyAt(track, 200)[0][0], 100);
  near(bodyAt(track, 220)[0][0], 100); // a little past the end: hold the last frame
  assert.equal(bodyAt(track, 300), null);
  assert.equal(bodyAt(track, 0), null);
  assert.equal(bodyAt({ size: [1, 1], ms: [], points: [] }, 0), null);
});

test("changes carry a sign, and no change has none", () => {
  assert.deepEqual([signed(4.2, "°"), signed(-8.4, "°"), signed(-0.3, "°")], ["+4°", "−8°", "0°"]);
  assert.deepEqual([signed(0.286, "torso"), signed(-0.001, "torso")], ["+0.29", "0.00"]);
});
