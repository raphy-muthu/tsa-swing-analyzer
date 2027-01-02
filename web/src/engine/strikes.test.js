import assert from "node:assert/strict";
import { test } from "node:test";
import { saysThoughtBefore, StrikeDetector } from "./strikes.js";

const SR = 48000;
let seed = 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

/** `seconds` of quiet noise with a click of each [time s, loudness]. */
function sound(seconds, clicks, noise = 0.004) {
  const a = Float32Array.from({ length: SR * seconds }, () => rand() * noise);
  for (const [t, amp] of clicks)
    for (let i = 0; i < 240; i++) a[Math.round(t * SR) + i] += amp * Math.exp(-i / 40) * Math.sign(rand());
  return a;
}
/** Counts strikes the way the microphone delivers sound: in small chunks. */
function count(a, level, chunk = 2048) {
  const d = new StrikeDetector(SR, level);
  let n = 0;
  for (let i = 0; i < a.length; i += chunk) n += d.push(a.subarray(i, i + chunk));
  return n;
}

test("each ball counts once, however the sound is cut up", () => {
  const a = sound(20, [
    [2, 0.8],
    [2.03, 0.9], // the ball hits the screen right after
    [8, 0.6],
    [15, 0.9],
  ]);
  for (const chunk of [128, 2048, 5000]) assert.equal(count(a, "near", chunk), 3);
});

test("the next bay counts only on a more sensitive setting", () => {
  const a = sound(10, [
    [2, 0.8],
    [6, 0.1],
  ]);
  assert.equal(count(a, "near"), 1);
  assert.equal(count(a, "far"), 2);
});

test("talking, wind and a steady loud range don't count", () => {
  const talk = Float32Array.from(
    { length: SR * 6 },
    (_, i) => 0.6 * Math.sin((2 * Math.PI * 220 * i) / SR) * Math.sin((Math.PI * i) / SR / 1.5) ** 2,
  );
  assert.equal(count(talk, "far"), 0);
  assert.equal(count(sound(6, [], 0.1), "near"), 0);
});

test("the app's own voice is ignored", () => {
  const d = new StrikeDetector(SR);
  d.ignore(3000);
  assert.equal(d.push(sound(2.5, [[2, 0.9]])), 0);
});

test("the swing thought is said less and less often", () => {
  const said = Array.from({ length: 20 }, (_, n) => n).filter(saysThoughtBefore);
  assert.deepEqual(said, [0, 1, 2, 4, 8, 16]);
});
