// Tests for the first-visit tutorial's rules (tour.js). Run: cd web && npm test
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { beforeEach, test } from "node:test";
import * as tour from "./tour.js";

// A stand-in for the browser's localStorage, emptied before each test (a "new browser").
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
beforeEach(() => {
  store.clear();
  if (tour.current() >= 0) tour.finish();
  store.clear();
});

test("the tour opens by itself on the first visit", () => {
  assert.equal(tour.startIfNew(), true);
  assert.equal(tour.current(), 0);
});

test("Skip closes the tour and it does not open by itself again", () => {
  tour.startIfNew();
  tour.next();
  tour.finish(); // the Skip button
  assert.equal(tour.current(), -1);
  assert.equal(tour.firstRunDone(), true);
  assert.equal(tour.startIfNew(), false);
  assert.equal(tour.current(), -1);
});

test("Replay tour opens it again from the first step after it was seen", () => {
  tour.markFirstRun();
  tour.start(); // the Replay tour button
  assert.equal(tour.current(), 0);
});

test("Next walks every step, then closes the tour and marks it seen", () => {
  tour.start();
  const seen = [];
  while (tour.current() >= 0) {
    seen.push(tour.STEPS[tour.current()].id);
    tour.next();
  }
  assert.deepEqual(seen, ["welcome", "film", "upload", "read", "practice", "check", "done"]);
  assert.equal(tour.firstRunDone(), true);
});

test("Back goes one step back and stops at the first step", () => {
  tour.start();
  tour.next();
  tour.next();
  tour.back();
  assert.equal(tour.current(), 1);
  tour.back();
  tour.back();
  assert.equal(tour.current(), 0);
});

test("listeners hear every change, and stop after unsubscribing", () => {
  let calls = 0;
  const off = tour.subscribe(() => calls++);
  tour.start();
  tour.next();
  off();
  tour.finish();
  assert.equal(calls, 2);
});

test("with no localStorage (private mode), the tour never nags", () => {
  const saved = globalThis.localStorage;
  globalThis.localStorage = undefined;
  try {
    assert.equal(tour.firstRunDone(), true);
    assert.equal(tour.startIfNew(), false);
  } finally {
    globalThis.localStorage = saved;
  }
});

test("every speech bubble is 25 words or fewer and every pose file exists", () => {
  for (const s of tour.STEPS) {
    assert.ok(tour.wordCount(s.say) <= 25, `${s.id}: ${tour.wordCount(s.say)} words`);
    assert.ok(existsSync(new URL(`../public/mascot/${s.pose}.svg`, import.meta.url)), s.pose);
  }
});
