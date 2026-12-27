// The 3D stick figure for the 3D view and for style matching. Port of swing/world.py: MediaPipe's world
// points (metres, hip-centred) cleaned, turned to face the same way, and cut from address to finish.
// One camera can't see depth well, so this shows a fault; scores still come from the 2D measurements.
import { SWAP } from "./data.js";
import { savgol } from "./numeric.js";

const sub = (a, b) => a.map((v, i) => v - b[i]);
const add = (a, b) => a.map((v, i) => v + b[i]);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const scale = (a, k) => a.map((v) => v * k);
const unit = (a) => scale(a, 1 / Math.hypot(...a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Fill missed frames, then smooth: depth jitters from frame to frame and impact blur makes wrists jump. */
export function clean(body, fps) {
  const n = body.length;
  const out = body.map((f) => f.map((p) => [...p]));
  const win = Math.max(7, Math.trunc(fps / 12) | 1); // ~80 ms: keeps the downswing, removes the jitter
  for (let j = 0; j < 33; j++)
    for (let k = 0; k < 3; k++) {
      let v = body.map((f) => f[j]?.[k] ?? NaN);
      const seen = v.map((x, i) => [x, i]).filter(([x]) => !Number.isNaN(x));
      if (!seen.length) v = v.map(() => 0);
      else if (seen.length < n) v = fillLine(v, seen);
      if (n > win) v = savgol(v, win, 3);
      for (let i = 0; i < n; i++) out[i][j][k] = v[i];
    }
  return out;
}

/** numpy.interp over the missing frames: the ends take the nearest seen value. */
function fillLine(v, seen) {
  let s = 0;
  return v.map((x, i) => {
    if (!Number.isNaN(x)) return x;
    while (s < seen.length - 1 && seen[s + 1][1] < i) s++;
    const [a, ia] = seen[s],
      next = seen[s + 1];
    if (i < ia || !next) return a;
    return a + ((next[0] - a) * (i - ia)) / (next[1] - ia);
  });
}

/** Right-handed, toe line along the target line, level on the feet, mid-hip at address at the origin. */
export function canonical(body, lefty, addr) {
  let a = body;
  if (lefty) {
    a = body.map((f) => f.map(([x, y, z]) => [-x, y, z]));
    for (const f of a) for (const [i, j] of SWAP) [f[i], f[j]] = [f[j], f[i]];
  }
  // The world axes follow the camera, so a tilted phone tips the golfer. The feet are flat on the ground at
  // address: (trail -> lead foot) and (heel -> toe), averaged over a few frames, give the true level.
  const w = a.slice(Math.max(0, addr - 4), addr + 5);
  const mean = (f) =>
    scale(
      w.map(f).reduce((s, p) => add(s, p)),
      1 / w.length,
    );
  const t = mean((f) => sub(scale(add(f[27], f[31]), 0.5), scale(add(f[28], f[32]), 0.5)));
  const toe = mean((f) => add(sub(f[31], f[29]), sub(f[32], f[30])));
  let down = unit(cross(t, toe));
  if (down[1] < 0) down = scale(down, -1);
  const z = unit(sub(t, scale(down, dot(t, down))));
  const R = [cross(down, z), down, z];
  const turned = a.map((f) => f.map((p) => R.map((row) => dot(row, p))));
  const hip = scale(add(turned[addr][23], turned[addr][24]), 0.5);
  return turned.map((f) => f.map(([x, y, zz]) => [x - hip[0], y, zz - hip[2]]));
}

/** The finish: the hands at their highest within 1.5 s after impact (the picture's y points down). */
export function finishIndex(px, impact, fps) {
  const end = Math.min(px.length - 1, impact + Math.trunc(1.5 * fps));
  if (end <= impact + 2) return end;
  let best = impact;
  const y = (i) => px[i][15][1] + px[i][16][1];
  for (let i = impact; i <= end; i++) if (y(i) < y(best)) best = i;
  return best;
}

/**
 * The 3D doc the 3D view reads (rig.js prep()): the same shape as results/<clip>_3d.json, with no club.
 * @param {string} id the swing's name
 * @param {{lefty: boolean, events: {address: number, top: number, impact: number}}} r analyzePose()'s result
 * @param {number[][][]} px the pixel pose of every frame, gaps filled
 * @param {number[][][]} body the world points of every frame ([NaN, NaN, NaN] when not found)
 * @param {number} fps frames read per second
 * @returns {object|null} null when too much of the swing is missing
 */
export function build3d(id, r, px, body, fps) {
  const { address, top, impact } = r.events;
  const fin = finishIndex(px, impact, fps);
  const f0 = Math.max(0, address - Math.trunc(0.25 * fps)); // a little stillness before address
  const part = body.slice(f0, fin + 1);
  const missing = part.filter((f) => Number.isNaN(f[0][0])).length;
  if (part.length < 10 || missing / part.length > 0.3) return null;
  const a = canonical(clean(part, fps), r.lefty, address - f0);
  const events = { address: address - f0, top: top - f0, impact: impact - f0, finish: part.length - 1 };
  return {
    id,
    player: "You",
    fps,
    source: "mediapipe-world",
    joints: 33,
    events: { ...events, real_fps: fps },
    frames: a.map((f) => f.flat().map((v) => Math.round(v * 1e4) / 1e4)),
  };
}
