// Checks the JS engine against the Python engine's own outputs.
// Fixtures come from tools/make_fixtures.py. Run: cd web && npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { analyzePose } from "./analyze.js";
import { firstStrongClick, impactTimeFromAudio, onsets, soundDelayMs } from "./audio.js";
import { fillNans, isLeftHanded } from "./data.js";
import { compute } from "./metrics.js";
import { convolveSame, gradient } from "./numeric.js";
import { detectPhases } from "./phases.js";
import { score } from "./scoring.js";
import { handSignals, smooth, torsoLen } from "./signals.js";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const S = load("./__fixtures__/smoothing.json");
const SW = load("./__fixtures__/swing_img1384.json");
const AU = load("./__fixtures__/audio_synthetic.json");
const RANGES = load("../../../data/ranges.json");

const close = (a, b, tol, what) => {
  assert.equal(a.length, b.length, `${what}: length`);
  a.forEach((v, i) => {
    const x = Array.isArray(v) ? v : [v],
      y = Array.isArray(b[i]) ? b[i] : [b[i]];
    x.forEach((xv, j) => assert.ok(Math.abs(xv - y[j]) <= tol, `${what}[${i}] JS ${xv} vs Python ${y[j]}`));
  });
};
const toFloat = (b64) => {
  const buf = Buffer.from(b64, "base64");
  const pcm = new Int16Array(buf.buffer, buf.byteOffset, buf.length / 2);
  return Float32Array.from(pcm, (v) => v / 32768);
};
const pose = SW.px.map((f) => f.map((q) => (q[0] == null ? [NaN, NaN] : q)));

test("smoothing matches scipy savgol_filter", () => {
  close(smooth(S.x1, 11), S.x1_win11, 1e-9, "x1 win 11");
  close(smooth(S.x1, 15), S.x1_win15, 1e-9, "x1 win 15");
  close(smooth(S.x2, 11), S.x2_win11, 1e-9, "x2 win 11");
  close(smooth(S.x_short, 11), S.x_short_win11, 1e-9, "short series");
});

test("gradient and moving average match numpy", () => {
  close(gradient(S.x1), S.x1_gradient, 1e-12, "gradient");
  close(convolveSame(S.speed, new Array(9).fill(1 / 9)), S.speed_ma9, 1e-12, "convolve same");
});

test("hand signals match on a real swing", () => {
  const px = fillNans(pose);
  assert.equal(isLeftHanded(px), SW.lefty);
  assert.ok(Math.abs(torsoLen(px) - SW.torso_len) < 1e-9);
  const s = handSignals(px, 11);
  close(s.height, SW.height, 1e-9, "height");
  close(s.speed, SW.speed, 1e-9, "speed");
});

test("phase detection finds the same frames as Python", () => {
  const px = fillNans(pose);
  assert.deepEqual(detectPhases(px, 0), SW.events_phone);
  assert.deepEqual(detectPhases(px), SW.events_golfdb);
});

test("metrics and scores match", () => {
  const px = fillNans(pose);
  const m = compute(px, SW.events_phone);
  for (const [k, v] of Object.entries(SW.metrics))
    assert.ok(Math.abs(m[k] - v) <= 0.0011, `${k}: JS ${m[k]} vs Python ${v}`);
  const sc = score(SW.metrics, RANGES);
  assert.deepEqual(sc.phases, SW.score.phases);
  assert.equal(sc.overall, SW.score.overall);
  assert.deepEqual(sc.ranked, SW.score.ranked);
  assert.equal(sc.fix_first?.key ?? null, SW.score.fix_first);
  for (const i of sc.metrics) {
    const py = SW.score.metrics[i.key];
    assert.ok(Math.abs(i.urgency_raw - py.urgency_raw) <= 0.011, `${i.key} urgency_raw`);
    assert.equal(i.rank_urgency, py.rank_urgency, `${i.key} rank_urgency`);
  }
});

test("analyzePose runs the whole chain (no audio)", () => {
  const r = analyzePose({ px: pose, ts: SW.ts, W: SW.W, ranges: RANGES });
  assert.deepEqual(r.events, SW.events_phone);
  assert.equal(r.impact_source, "pose");
  assert.equal(r.score.fix_first?.key ?? null, SW.score.fix_first);
});

test("impact by sound matches", () => {
  const a = toFloat(AU.pcm_int16_b64);
  const on = onsets(a, AU.sr);
  assert.deepEqual(
    on.slice(0, AU.onsets.length).map(([t]) => t),
    AU.onsets.map(([t]) => t),
  );
  on.slice(0, AU.onsets.length).forEach(([, s], i) =>
    assert.ok(Math.abs(s - AU.onsets[i][1]) / AU.onsets[i][1] < 1e-3, `strength ${i}`),
  );
  assert.equal(firstStrongClick(a, AU.sr), AU.first_strong_click);
  assert.equal(impactTimeFromAudio(a, 420, AU.sr), AU.impact_near_420);
  assert.equal(impactTimeFromAudio(a, 1500, AU.sr), AU.impact_near_1500);
  assert.ok(Math.abs(soundDelayMs(3.5) - AU.sound_delay_3_5) < 1e-9);
});

test("clip-timing checks match the Python engine", () => {
  // Same pose, but the clock says the clip began 0.5 s before the top / ended 0.1 s after impact.
  const ev = SW.events_phone,
    n = SW.ts.length;
  const late = SW.ts.map((t, i) => (i === 0 ? SW.ts[ev.top] - 500 : t));
  assert.equal(
    analyzePose({ px: pose, ts: late, W: SW.W, ranges: RANGES }).error,
    "the video starts after the swing began",
  );
  const early = SW.ts.map((t, i) => (i === n - 1 ? SW.ts[ev.impact] + 100 : t));
  assert.equal(
    analyzePose({ px: pose, ts: early, W: SW.W, ranges: RANGES }).error,
    "the video stops at impact",
  );
});
