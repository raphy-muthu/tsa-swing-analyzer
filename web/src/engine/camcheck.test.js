// The camera position check, on the median pro's 3D setup "filmed" from different places.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkCamera, steady, TIPS } from "./camcheck.js";

const flat = JSON.parse(readFileSync(new URL("../../../data/pro_3d.json", import.meta.url), "utf8"))
  .frames[0];
const W = 1080,
  H = 1920;

/** The pro at setup as the live camera reports it. size: picture heights per metre. */
function film({ deg = 0, size = 0.35, x = 0.5, y = 0.5, lefty = false } = {}) {
  const t = (deg * Math.PI) / 180;
  const pts = Array.from({ length: 33 }, (_, i) => {
    const [a, b, c] = flat.slice(i * 3, i * 3 + 3);
    return {
      x: x + (((lefty ? -1 : 1) * (a * Math.cos(t) + c * Math.sin(t)) * size) / W) * H,
      y: y + b * size,
      visibility: 1,
    };
  });
  if (lefty) for (let i = 11; i < 32; i += 2) [pts[i], pts[i + 1]] = [pts[i + 1], pts[i]];
  return pts;
}
const tip = (o) => checkCamera(film(o), W, H).tip;

test("straight behind the hands is a good spot, for right- and left-handers", () => {
  assert.deepEqual(checkCamera(film(), W, H), { tip: null, usable: true });
  assert.equal(tip({ lefty: true }), null);
  assert.equal(tip({ deg: 12 }), null);
  assert.equal(tip({ deg: -12 }), null);
});

test("a camera off the target line says which way to move it", () => {
  assert.equal(tip({ deg: 45 }), "front");
  assert.equal(tip({ deg: -45 }), "back");
  assert.equal(tip({ deg: 45, lefty: true }), "front");
  assert.equal(checkCamera(film({ deg: 45 }), W, H).usable, true); // a tip, not a block
});

test("distance, head room and aim", () => {
  assert.equal(tip({ size: 0.1 }), "far");
  assert.equal(tip({ y: 0.26 }), "room");
  assert.equal(tip({ x: 0.15, size: 0.2 }), "side");
});

test("a missing head, feet or body stops the recording", () => {
  assert.deepEqual(checkCamera(null, W, H), { tip: "nobody", usable: false });
  assert.deepEqual(checkCamera(film({ y: 0.85 }), W, H), { tip: "feet", usable: false });
  const p = film();
  p[0].visibility = 0.1;
  assert.deepEqual(checkCamera(p, W, H), { tip: "head", usable: false });
});

test("a tip shows only after it has held, and every tip has words", () => {
  const s = steady(600);
  assert.equal(s("front", 0), null);
  assert.equal(s("front", 599), null);
  assert.equal(s("front", 600), "front");
  assert.equal(s(null, 700), "front");
  assert.equal(s("front", 800), "front");
  assert.equal(s(null, 900), "front");
  assert.equal(s(null, 1500), null);
  for (const t of Object.values(TIPS)) assert.ok(t.split(" ").length <= 9, t);
});
