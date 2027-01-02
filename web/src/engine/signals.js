// Port of swing/signals.py: smoothed, size-normalized hand signals the phase detector uses.
// Pose arrays: px[frame][landmark] = [x, y] in pixels (MediaPipe's 33 landmarks).
import { gradient, median, savgol } from "./numeric.js";

const mid = (p, a, b) => [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2];

/**
 * The median shoulder-to-hip distance in pixels: the unit for every length.
 * @param {number[][][]} px frames x 33 x [x, y]
 */
export function torsoLen(px) {
  return median(
    px.map((p) => {
      const s = mid(p, 11, 12),
        h = mid(p, 23, 24);
      return Math.hypot(s[0] - h[0], s[1] - h[1]);
    }),
  );
}

/** Savitzky-Golay smoothing like swing.signals.smooth: x is 1-D, or 2-D (smoothed per column). */
export function smooth(x, win = 11, poly = 2) {
  const n = x.length;
  win = Math.min(win, n - (1 - (n % 2)));
  if (!(win > poly + 2)) return x;
  if (!Array.isArray(x[0])) return savgol(x, win, poly);
  const cols = x[0].map((_, c) =>
    savgol(
      x.map((row) => row[c]),
      win,
      poly,
    ),
  );
  return x.map((_, i) => cols.map((col) => col[i]));
}

/** Hands = midpoint of both wrists, in torso lengths.
 *  height: + = above hip level (image y points down).  speed: torso lengths per frame. */
export function handSignals(px, win = 11) {
  const L = torsoLen(px);
  const hands = smooth(
    px.map((p) => mid(p, 15, 16)),
    win,
  ).map(([x, y]) => [x / L, y / L]);
  const hipY = median(px.map((p) => (p[23][1] + p[24][1]) / 2)) / L;
  const gx = gradient(hands.map((h) => h[0])),
    gy = gradient(hands.map((h) => h[1]));
  return {
    height: hands.map((h) => hipY - h[1]),
    x: hands.map((h) => h[0]),
    speed: gx.map((v, i) => Math.hypot(v, gy[i])),
  };
}
