// The 3D body and the style match give Python's numbers (fixture world_style.json, tools/make_fixtures.py).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SWAP } from "./data.js";
import { RANGES } from "./practice.js";
import { match, shifted } from "./style.js";
import { build3d, canonical, clean, finishIndex } from "./world.js";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const F = load("./__fixtures__/world_style.json");
const PROS = load("./pro-styles.json");
const righty = F.body.map((f) => f.map((p) => p.map((v) => (v == null ? NaN : v))));
const lefty = righty.map((f) => {
  const g = f.map(([x, y, z]) => [-x, y, z]);
  for (const [i, j] of SWAP) [g[i], g[j]] = [g[j], g[i]];
  return g;
});
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

for (const [name, body] of [
  ["righty", righty],
  ["lefty", lefty],
])
  test(`the 3D body and the pro match, ${name}`, () => {
    const a = canonical(clean(body, 60), name === "lefty", 0);
    F[name].frames.forEach((f, i) => a[i * 20].flat().forEach((v, k) => near(v, f[k], 1e-6)));
    const m = match({ frames: a.map((f) => f.flat()), events: F.events }, PROS);
    const want = F[name].match;
    assert.deepEqual(
      m.pros.map((p) => p.id),
      want.pros.map((p) => p.id),
    );
    m.pros.forEach((p, i) => near(p.similarity, want.pros[i].similarity, 0.011));
    for (const [k, v] of Object.entries(want.shift)) near(m.shift[k], v, 1.1e-4);
  });

test("ranges move toward the matched pros, and stay put with no match", () => {
  const got = shifted(RANGES, F.righty.match);
  for (const [k, r] of Object.entries(F.shifted)) for (const p of Object.keys(r)) near(got[k][p], r[p], 1e-9);
  assert.equal(shifted(RANGES, null), RANGES);
});

test("the 3D doc runs from just before address to the highest hands", () => {
  const px = righty.map((_, i) => Array.from({ length: 33 }, () => [0, i === 55 ? 1 : 100]));
  assert.equal(finishIndex(px, 40, 60), 55);
  const r = { lefty: false, events: { address: 0, top: 20, impact: 40 } };
  const doc = build3d("a", r, px, righty, 60);
  assert.equal(doc.frames.length, 56);
  assert.deepEqual(doc.events, { address: 0, top: 20, impact: 40, finish: 55, real_fps: 60 });
  const gone = righty.map((f, i) => (i % 2 ? f : f.map(() => [NaN, NaN, NaN])));
  assert.equal(build3d("a", r, px, gone, 60), null);
});
