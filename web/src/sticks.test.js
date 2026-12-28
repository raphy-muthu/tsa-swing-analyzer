import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PRO_POSE } from "./engine/practice.js";
import { drawable, figures } from "./sticks.js";

const SW = JSON.parse(
  readFileSync(new URL("./engine/__fixtures__/swing_img1384.json", import.meta.url), "utf8"),
);
const body = (ph) => SW.px[SW.events_phone[ph]].map(([x, y]) => [x / SW.W, y / SW.H]);
const box = [0, 0, SW.W, SW.H];
const s = {
  keypoints: { setup: body("address"), top: body("top"), impact: body("impact") },
  crops: { setup: box, top: box, impact: box },
};

test("both figures fit in the box, feet near the bottom, heads above hips", () => {
  for (const phase of ["setup", "top", "impact"]) {
    const f = figures(s, PRO_POSE, phase, 400, 500);
    for (const who of [f.you, f.pro]) {
      const pts = who.lines.flat();
      assert.ok(
        pts.every(([x, y]) => x >= 0 && x <= 400 && y >= 0 && y <= 500),
        phase,
      );
      assert.ok(Math.max(...pts.map((p) => p[1])) > 400);
      assert.ok(who.head.r > 5 && who.head.y - who.head.r > 0);
    }
  }
});

test("a body with missing feet or head can't be drawn", () => {
  assert.equal(drawable(null), false);
  const kp = { ...s.keypoints, top: s.keypoints.top.map((p, i) => (i === 0 ? null : p)) };
  assert.equal(figures({ ...s, keypoints: kp }, PRO_POSE, "top", 400, 500), null);
});
