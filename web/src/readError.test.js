import assert from "node:assert/strict";
import { test } from "node:test";
import { TIMING_ERRORS } from "./engine/analyze.js";
import { readProblem } from "./readError.js";

test("each reason gets its own advice", () => {
  const texts = [
    "no swings analyzed: no golfer found in most frames",
    ...TIMING_ERRORS,
    "no swings analyzed: couldn't read this clip",
    "The analysis stopped when the page closed. Film your swings again.",
    "the pose model didn't load",
  ].map((e) => readProblem(e));
  assert.equal(new Set(texts.map((t) => t.text)).size, texts.length);
  assert.ok(texts.every((t) => t.title));
});

test("an unknown reason gets the general advice and never shows the raw message", () => {
  for (const e of [null, undefined, "", "Traceback: /Users/me/x.py"])
    assert.deepEqual(Object.values(readProblem(e))[0], null);
  assert.ok(!readProblem("Traceback: /Users/me/x.py").text.includes("Users"));
});

test("two videos that failed for two reasons get both pieces of advice", () => {
  const p = readProblem("no swings analyzed: no golfer found in most frames; the video stops at impact");
  assert.equal(p.title, null);
  assert.match(p.text, /whole body.*hold your finish/);
});
