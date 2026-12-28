// Checks the retest, trend, tempo and coach-pick ports against Python's own outputs (progress.json).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { drillById } from "./practice.js";
import { due, retest, trends } from "./progress.js";
import { build, coachPick } from "./range.js";
import { describe, ratio, toneTimes, TOUR } from "./tempo.js";

const F = JSON.parse(readFileSync(new URL("./__fixtures__/progress.json", import.meta.url), "utf8"));

test("what gets retested, and whether it held, match Python for 60 practice histories", () => {
  let results = 0;
  for (const h of F.histories) {
    const [urgency, club, expected] = h.next;
    assert.deepEqual(due(h.rows), h.due);
    assert.deepEqual(retest(h.rows, urgency, "2026-12-20_range", club), expected);
    results += expected != null;
  }
  assert.ok(results > 20, "enough histories have something to retest");
});

test("trends match Python for the same histories", () => {
  for (const h of F.histories) assert.deepEqual(trends(h.swings, h.rows), h.trends);
});

test("a coach's drill goes first in the same block as in Python", () => {
  for (const { focus, rung, plan: expected } of F.coach_picks) {
    const plan = build(focus, "small", null);
    coachPick(plan, drillById("setup-reps"), rung);
    const compact = plan.blocks.map((b) => ({ ...b, steps: b.steps.map((s) => [s.id, s.name]) }));
    assert.deepEqual(compact, expected.blocks);
  }
});

test("tempo ratios match Python, and the tones keep the ratio", () => {
  for (const [events, expected] of F.tempo) assert.equal(ratio(events), expected);
  assert.equal(ratio(undefined), null);
  const t = toneTimes(3, 1000);
  assert.deepEqual(t, { start: 0, top: 750, impact: 1000 });
  assert.match(describe(TOUR.p50), /close to tour/);
  assert.match(describe(1.5), /backswing is quick/);
  assert.match(describe(6), /backswing is slow/);
  assert.equal(describe(null), null);
});
