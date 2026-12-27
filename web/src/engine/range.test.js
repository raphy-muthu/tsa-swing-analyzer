// Checks the JS practice ladders and range sessions against the Python engine's own outputs.
// Fixtures come from tools/make_fixtures.py (range_sessions.json). Run: cd web && npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as P from "./practice.js";
import {
  adapt,
  ballsIn,
  build,
  chooseFocus,
  clubNote,
  focusFor,
  pyRound,
  split,
  summarize,
} from "./range.js";
import { score } from "./scoring.js";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const R = load("./__fixtures__/range_sessions.json");
const RANGES = load("../../../data/ranges.json");

// Same shape as compact() in make_fixtures.py: block steps reduced to [id, name].
const compact = (plan) => ({
  ...plan,
  blocks: plan.blocks.map((b) => ({ ...b, steps: b.steps.map((s) => [s.id, s.name]) })),
});

test("Python-style rounding sends halves to the even number", () => {
  assert.deepEqual([0.5, 1.5, 2.5, 3.5, 2.4, 2.6].map(pyRound), [0, 2, 2, 4, 2, 3]);
});

test("balls are split across blocks exactly as in Python", () => {
  for (const [total, weights, expected] of R.split)
    assert.deepEqual(split(total, weights), expected, `${total}`);
});

test("bucket sizes: names, counts, and the 10 to 200 limit", () => {
  assert.equal(ballsIn("medium"), 70);
  assert.equal(ballsIn(37), 37);
  assert.throws(() => ballsIn(9));
  assert.throws(() => ballsIn(201));
});

test("every ladder, with direction variants, matches Python", () => {
  for (const [key, expected] of Object.entries(R.ladders)) {
    const [fam, metric, side] = key.split("|");
    const lad = P.ladder(fam, metric === "None" ? null : metric, Number(side));
    const ids = Object.fromEntries(Object.entries(lad).map(([r, ds]) => [r, ds.map((d) => d.id)]));
    assert.deepEqual(ids, expected, key);
  }
});

test("check swing pass rule matches Python for every pair of scores", () => {
  for (const [checkin, start, expected] of R.passed) assert.equal(P.passed(checkin, start), expected);
  for (const [family, club, expected] of R.club_notes)
    assert.equal(clubNote(family && { family }, club), expected, `${family} ${club}`);
});

test("session plans match Python for every fault, direction, bucket and level", () => {
  for (const c of R.plans) {
    assert.deepEqual(compact(build(c.focus, c.bucket, c.ladder_rung)), c.plan, JSON.stringify(c.focus));
  }
});

test("a full plan matches Python down to the drill text", () => {
  const f = R.plans[5].focus;
  assert.deepEqual(build(f, "medium", null), R.full_plan);
});

test("after the check swing: adapting the plan and the summary match Python", () => {
  for (const c of R.plans.filter((p) => p.adapt)) {
    const plan = build(c.focus, c.bucket, c.ladder_rung);
    const check = adapt(plan, c.check_urgency);
    assert.deepEqual(check, c.adapt);
    assert.deepEqual(compact(plan), c.adapted);
    assert.deepEqual(summarize(plan, c.progress, check), c.summary);
  }
});

test("choosing the focus from scored swings matches Python", () => {
  for (const c of R.focus_cases) {
    const sess = score(c.session, RANGES);
    const per = c.swings.map((s) => score(s, RANGES));
    assert.deepEqual(chooseFocus(sess, per), c.choose);
    assert.deepEqual(focusFor(sess, c.family, c.metric), c.focus_for, `${c.family} ${c.metric}`);
  }
});

test("every drill uses only common range gear", () => {
  const allowed = new Set(["club", "ball", "balls", "tee", "bag", "headcover", "phone"]);
  for (const d of Object.values(P.allDrills())) {
    for (const g of d.gear) assert.ok(allowed.has(g), `${d.id}: ${g}`);
  }
});
