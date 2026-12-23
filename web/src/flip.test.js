// Tests for mirroring a golfer. Run: cd web && npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { flipped } from "./flip.js";

const kp = Array.from({ length: 33 }, (_, i) => [i / 64, 0.5]);
const swing = {
  lefty: false,
  keypoints: { setup: kp },
  crops: { setup: [100, 0, 300, 400] },
  plane: { ball: [280, 390], back: { p0: [150, 200], u: [-0.6, -0.8], angle: 4 } },
};

test("a mirrored golfer swaps sides, and the ball stays on the same spot of the photo", () => {
  const f = flipped(swing);
  assert.equal(f.lefty, true);
  assert.deepEqual(f.keypoints.setup[11], [1 - 12 / 64, 0.5]);
  const across = (s) => (s.plane.ball[0] - s.crops.setup[0]) / (s.crops.setup[2] - s.crops.setup[0]);
  assert.ok(Math.abs(across(f) - (1 - across(swing))) < 1e-9);
  assert.deepEqual(f.plane.back.u, [0.6, -0.8]);
});

test("mirroring twice gives the same golfer back", () => {
  const f = flipped(flipped(swing));
  assert.deepEqual(f.keypoints, swing.keypoints);
  assert.deepEqual(f.crops, swing.crops);
  assert.equal(f.flipped, false);
});
