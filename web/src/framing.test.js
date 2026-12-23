// Tests for how Compare frames two golfers. Run: cd web && npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { frameBoth } from "./framing.js";

/** A stick golfer: head at (x, top), feet at (x, bottom), hands out to one side. */
const golfer = (x, top, bottom, size) => {
  const Y = Array.from({ length: 33 }, (_, i) => [x, top + ((bottom - top) * i) / 32]);
  for (const i of [0, 7, 8]) Y[i] = [x, top];
  for (const i of [31, 32]) Y[i] = [x, bottom];
  Y[15] = [x + (bottom - top) * 0.3, (top + bottom) / 2];
  return { Y, YA: Y, G: Y, size };
};
const fits = ([x, y, w, h], { Y, size }) => {
  const e = 1e-6;
  assert.ok(x >= -e && y >= -e && x + w <= size[0] + e && y + h <= size[1] + e, "inside the photo");
  for (const p of Y)
    assert.ok(p[0] >= x - e && p[0] <= x + w + e && p[1] >= y - e && p[1] <= y + h + e, "golfer in frame");
};

test("two photos of different sizes: both fill their panel, same shape, nobody cut off", () => {
  const you = golfer(200, 200, 800, [560, 900]);
  const them = golfer(300, 100, 560, [650, 600]); // little ground under the feet
  const b = frameBoth(you, them, null);
  fits(b.you, you);
  fits(b.them, them);
  assert.ok(Math.abs(b.you[2] / b.you[3] - b.them[2] / b.them[3]) < 1e-9);
  assert.ok(Math.abs(b.them[3] / b.you[3] - 460 / 600) < 1e-9); // the same size on screen
});

test("a golfer at the edge of the photo still fits", () => {
  const you = golfer(20, 10, 890, [560, 900]);
  const them = golfer(400, 90, 700, [650, 720]);
  const b = frameBoth(you, them, null);
  fits(b.you, you);
  fits(b.them, them);
});
