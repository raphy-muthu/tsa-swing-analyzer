// Tests for the Analysis tab's clocks and number formats. Run: cd web && npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { METRICS } from "../../engine/scoring.js";
import { FOCUS, gapText, momentOf, msAt, replayWindow, sAt, showRange, showValue } from "./moments.js";

const ev = { address: 2800, takeaway: 3270, top: 3790, impact: 4110 };

test("every measurement has a moment in the swing", () => {
  assert.deepEqual(Object.keys(FOCUS).sort(), Object.keys(METRICS).sort());
});

test("the swing clock and the video clock agree both ways", () => {
  assert.equal(msAt(ev, 0), 2800);
  assert.equal(msAt(ev, 1), 3790);
  assert.equal(msAt(ev, 2), 4110);
  for (const s of [0, 0.3, 1, 1.6, 2, 2.5, 3]) assert.ok(Math.abs(sAt(ev, msAt(ev, s)) - s) < 1e-9);
  assert.equal(sAt(ev, 0), 0);
  assert.equal(sAt(ev, 99999), 3);
});

test("the club plane uses the frame it was measured on", () => {
  const swing = {
    event_frames: { address: 100, top: 200, impact: 240 },
    plane: { back: { f: 170 }, down: { f: 230 } },
  };
  assert.equal(momentOf(swing, "club_plane_back"), 0.7);
  assert.equal(momentOf(swing, "club_plane_down"), 1.75);
  assert.equal(momentOf({}, "club_plane_back"), 0.5);
  assert.equal(momentOf(swing, "early_extension"), 2);
});

test("the replay covers the swing and stays inside the clip", () => {
  assert.deepEqual(replayWindow(ev, 60), [2.47, 5.31]);
  assert.deepEqual(replayWindow({ address: 100, takeaway: 300, top: 900, impact: 1200 }, 1.5), [0, 1.5]);
  const waited = replayWindow({ ...ev, address: 200, takeaway: 9000, top: 9700, impact: 10000 }, 60);
  assert.equal(waited[0], 7.3); // a long wait over the ball is cut
});

test("numbers read like a golfer would say them", () => {
  assert.equal(showValue(32.961, "°"), "33°");
  assert.equal(showValue(-0.4, "°"), "0°");
  assert.equal(showValue(0.286, "torso"), "0.29");
  assert.equal(showRange({ p15: -7.7, p85: 3.3, unit: "°" }), "-8° to 3°");
});

test("the gap to the pros reads as degrees or a share of your torso", () => {
  assert.match(gapText({ value: 40, p50: 29.6, unit: "°" }), /about 10° away/);
  assert.match(gapText({ value: 0.05, p50: 0.29, unit: "" }), /about 24% of your torso length away/);
});
