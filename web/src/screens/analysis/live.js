// The lines and live numbers over the swing video: your body at any video time, and four measurements of it.
// No React in here, so live.test.js can test it. The points are the ones the scores use
// (swing/track.py, or local/video.js in the browser), so at impact these are the scored numbers.
import { kneeFlex, measure, spineTilt, toPixels } from "../../livemetrics.js";

const EDGE_MS = 40; // past the first or last frame by more than this, the body wasn't read

/** Your 33 points at video time `ms`, in the video's pixels, or null outside the part that was read. */
export function bodyAt(track, ms) {
  const { ms: t, points, size } = track;
  const n = t.length;
  if (!n || ms < t[0] - EDGE_MS || ms > t[n - 1] + EDGE_MS) return null;
  let lo = 0,
    hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (t[m] <= ms) lo = m;
    else hi = m;
  }
  const k = hi === lo ? 0 : Math.max(0, Math.min(1, (ms - t[lo]) / (t[hi] - t[lo])));
  const a = points[lo],
    b = points[hi];
  const at = (i) => a[i] + (b[i] - a[i]) * k;
  return Array.from({ length: 33 }, (_, j) => [at(2 * j) * size[0], at(2 * j + 1) * size[1]]);
}

/** Right-handed copy of a body, as the measurements need it. */
function righty(p, [w, h], lefty) {
  return lefty
    ? toPixels(
        p.map(([x, y]) => ({ x: x / w, y: y / h })),
        w,
        h,
        true,
      )
    : p;
}

/**
 * The four live numbers. A: your body at address, X: your body now (both from bodyAt).
 * since: how far an angle is from where it started; distances already count from the start.
 */
export function liveNumbers(track, A, X, lefty) {
  const a = righty(A, track.size, lefty),
    x = righty(X, track.size, lefty);
  const angle = (key, label, f) => ({ key, label, unit: "°", value: f(x), since: f(x) - f(a) });
  const moved = (key, label, metric) => ({ key, label, unit: "torso", value: measure(metric, a, x) });
  return [
    angle("spine", "Spine bend", spineTilt),
    angle("knee", "Trail knee", kneeFlex),
    moved("hips", "Hips to ball", "early_extension"),
    moved("head", "Head height", "head_rise_impact"),
  ];
}

/** "+4°", "−8°", "0.29", "−0.10": with a sign, so you can see which way it went. */
export function signed(v, unit) {
  const t = unit === "°" ? String(Math.abs(Math.round(v))) : Math.abs(v).toFixed(2);
  return (Number(t) === 0 ? "" : v < 0 ? "−" : "+") + t + (unit === "°" ? "°" : "");
}
