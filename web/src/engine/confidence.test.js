// The confidence label matches Python's (fixture confidence.json from tools/make_fixtures.py).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ofSession, ofSwing } from "./confidence.js";

const F = JSON.parse(readFileSync(new URL("./__fixtures__/confidence.json", import.meta.url), "utf8"));

test("each swing gets Python's level and reasons", () => {
  for (const [swing, expected] of F.swings) assert.deepEqual(ofSwing(swing), expected);
  assert.equal(new Set(F.swings.map(([, e]) => e.level)).size, 3); // the fixture covers every level
});

test("a session drops a level when its swings disagree", () => {
  for (const [i, j, expected] of F.sessions) {
    const a = F.swings[i][0];
    assert.deepEqual(ofSession(a, [a, F.swings[j][0]]), expected);
  }
});
