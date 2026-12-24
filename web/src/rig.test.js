import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as THREE from "three";
import { clubAt, frameOf, holdClub, poseAt, prep, retarget } from "./rig.js";

const pro = JSON.parse(readFileSync(new URL("../../data/pro_3d.json", import.meta.url)));

test("the club keeps its length while it turns between frames", () => {
  const g = new THREE.Vector3();
  const c = clubAt({ g, h: new THREE.Vector3(1, 0, 0) }, { g, h: new THREE.Vector3(0, 1, 0) }, 0.5);
  assert.ok(Math.abs(c.h.length() - 1) < 1e-6);
});

test("the pro's club, in your body, starts in the hands and stays above the ground", () => {
  const you = prep(pro);
  const sw = retarget(prep(pro), you);
  for (let s = 0; s <= 3; s += 0.05) {
    const p = poseAt(sw, frameOf(sw, s));
    assert.ok(p.club.g.distanceTo(p[19].clone().add(p[20]).multiplyScalar(0.5)) < 0.03);
    assert.ok(p.club.h.y > -0.06, `club under the ground at ${s}`);
  }
});

test("both hands are on the club", () => {
  const sw = holdClub(prep(pro));
  sw.pts.forEach((p, k) => {
    assert.ok(Math.abs(p[19].distanceTo(p[20]) - 0.08) < 0.001);
    assert.ok(p[19].distanceTo(sw.club[k].g) < 0.05);
  });
});

test("a swing without a club still has a body", () => {
  const { club, ...old } = pro;
  assert.ok(club);
  assert.equal(poseAt(prep(old), 0).club, undefined);
});
