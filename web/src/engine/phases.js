// Port of swing/phases.py: find address, takeaway, top and impact from pose alone.
// Hand height over a swing: flat (setup) -> rise (backswing) -> peak (top) -> deep V (impact).
import { argmax, argmin, convolveSame } from "./numeric.js";
import { handSignals } from "./signals.js";

export const TOP_WIN = 15,
  TOP_EPS = 0.01,
  IMPACT_WIN = 11;
export const GOLFDB_IMPACT_OFFSET = 3; // TV slow-mo only; phone video uses the impact sound
export const TAKEAWAY_FRAC = 0.15,
  STILL_WIN = 9;

/** Deepest V: a low point with high hands both before it (top) and after it (finish). */
export function findImpact(h) {
  const before = [],
    after = new Array(h.length);
  h.forEach((v, i) => before.push(i ? Math.max(before[i - 1], v) : v));
  for (let i = h.length - 1; i >= 0; i--) after[i] = i === h.length - 1 ? h[i] : Math.max(after[i + 1], h[i]);
  return argmax(h.map((v, i) => Math.min(before[i], after[i]) - v));
}

/**
 * The top of the backswing: the highest the hands get before impact.
 * @param {number[]} h hand height per frame
 * @param {number} impact the frame of impact
 */
export function findTop(h, impact) {
  const seg = h.slice(0, impact + 1),
    top = Math.max(...seg);
  let last = 0;
  seg.forEach((v, i) => {
    if (v >= top - TOP_EPS) last = i;
  });
  return last;
}

/** Walk back from the fastest backswing frame until hand speed drops under 15% of that peak. */
export function findTakeaway(speed, top, impact) {
  if (top < 3) return 0;
  const lo = Math.max(0, top - 4 * Math.max(impact - top, 1));
  const peak = lo + argmax(speed.slice(lo, top + 1));
  const thr = TAKEAWAY_FRAC * speed[peak];
  let i = peak;
  while (i > 0 && speed[i] > thr) i--;
  return i;
}

/** Stillest stretch before takeaway: setup posture without waggles. */
export function findAddress(speed, takeaway, top) {
  const lo = Math.max(0, takeaway - Math.trunc(top - takeaway));
  if (takeaway <= lo) return takeaway;
  const k = convolveSame(speed, new Array(STILL_WIN).fill(1 / STILL_WIN));
  return lo + argmin(k.slice(lo, takeaway + 1));
}

/**
 * The frames of address, takeaway, top and impact (swing/phases.py).
 * @param {number[][][]} px frames x 33 x [x, y], right-handed
 * @param {number} [impactOffset] frames added to impact; 0 for phone video
 * @returns {{address: number, takeaway: number, top: number, impact: number}}
 */
export function detectPhases(px, impactOffset = GOLFDB_IMPACT_OFFSET) {
  const hImp = handSignals(px, IMPACT_WIN);
  const impact = Math.min(px.length - 1, findImpact(hImp.height) + impactOffset);
  const hTop = handSignals(px, TOP_WIN).height;
  const top = findTop(hTop, impact - impactOffset);
  const takeaway = findTakeaway(hImp.speed, top, impact - impactOffset);
  const address = findAddress(hImp.speed, takeaway, top);
  return { address, takeaway, top, impact };
}
