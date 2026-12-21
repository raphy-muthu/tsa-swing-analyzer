// The same measurements and urgency score as the Python engine (swing/metrics.py,
// swing/scoring.py), ported line for line so the live check agrees with session reports.
// Points are MediaPipe landmarks in PIXELS: [x, y]. Right-handed, filmed down the line.

const NOSE = 0,
  L_SH = 11,
  R_SH = 12,
  R_EL = 14,
  L_WR = 15,
  R_WR = 16;
const L_HIP = 23,
  R_HIP = 24,
  R_KNEE = 26,
  L_ANK = 27,
  R_ANK = 28,
  L_TOE = 31,
  R_TOE = 32;
const SWAP = [
  [11, 12],
  [13, 14],
  [15, 16],
  [17, 18],
  [19, 20],
  [21, 22],
  [23, 24],
  [25, 26],
  [27, 28],
  [29, 30],
  [31, 32],
  [1, 4],
  [2, 5],
  [3, 6],
  [7, 8],
  [9, 10],
];

const mid = (p, a, b) => [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2];
const deg = (r) => (r * 180) / Math.PI;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function angle(a, b, c) {
  const u = [a[0] - b[0], a[1] - b[1]],
    v = [c[0] - b[0], c[1] - b[1]];
  const cos = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v));
  return deg(Math.acos(Math.max(-1, Math.min(1, cos))));
}
export const spineTilt = (p) => {
  const s = mid(p, L_SH, R_SH),
    h = mid(p, L_HIP, R_HIP);
  return deg(Math.atan2(s[0] - h[0], -(s[1] - h[1])));
};
export const kneeFlex = (p) => 180 - angle(p[R_HIP], p[R_KNEE], p[R_ANK]);
export const torso = (p) => dist(mid(p, L_SH, R_SH), mid(p, L_HIP, R_HIP));

/** MediaPipe normalized landmarks -> pixel points; mirrored (and L/R swapped) for left-handers. */
export function toPixels(lms, w, h, lefty) {
  const p = lms.map((l) => [l.x * w, l.y * h]);
  if (!lefty) return p;
  const m = p.map(([x, y]) => [w - x, y]);
  for (const [a, b] of SWAP) [m[a], m[b]] = [m[b], m[a]];
  return m;
}

/** Down-the-line: a right-hander's hands sit to the right of the hips at address. */
export const isLefty = (lms) => (lms[15].x + lms[16].x) / 2 < (lms[23].x + lms[24].x) / 2;

/** One measurement. A = address pose, X = the held pose (top or impact); setup ones use A only. */
export function measure(key, A, X) {
  const L = torso(A);
  const sh = (p) => mid(p, L_SH, R_SH),
    hip = (p) => mid(p, L_HIP, R_HIP),
    hands = (p) => mid(p, L_WR, R_WR);
  switch (key) {
    case "hip_bend":
      return spineTilt(A);
    case "knee_bend":
      return kneeFlex(A);
    case "hip_depth":
      return ((A[R_ANK][0] + A[L_ANK][0]) / 2 - hip(A)[0]) / L;
    case "chest_over_toes":
      return (sh(A)[0] - (A[R_TOE][0] + A[L_TOE][0]) / 2) / L;
    case "hand_reach":
      return (hands(A)[0] - sh(A)[0]) / L;
    case "hand_height":
      return (hip(A)[1] - hands(A)[1]) / L;
    case "spine_change_top":
    case "spine_change_impact":
      return spineTilt(X) - spineTilt(A);
    case "head_rise_impact":
      return (A[NOSE][1] - X[NOSE][1]) / L;
    case "head_toward_ball_impact":
      return (X[NOSE][0] - A[NOSE][0]) / L;
    case "early_extension":
      return (hip(X)[0] - hip(A)[0]) / L;
    case "trail_elbow_top":
      return (X[R_SH][1] - X[R_EL][1]) / L;
    case "trail_knee_change_top":
      return kneeFlex(X) - kneeFlex(A);
    default:
      throw new Error(`Unknown measurement ${key}`);
  }
}

/** Same as scoring.urgency in Python. */
export function urgency(v, r) {
  const lo = r.p15,
    md = r.p50,
    hi = r.p85,
    xlo = r.p2_5,
    xhi = r.p97_5,
    noise = r.noise || 0;
  const width = Math.max(hi - lo, 1e-9);
  if (v >= lo && v <= hi) {
    const half = v < md ? md - lo : hi - md;
    return Math.round(1 + 2 * Math.min(1, Math.abs(v - md) / Math.max(half, 1e-9)));
  }
  const side = v < lo ? -1 : 1;
  const edge = side < 0 ? lo : hi,
    extreme = side < 0 ? xlo : xhi;
  const out = Math.max(0, Math.abs(v - edge) - noise);
  const span = Math.max(Math.abs(extreme - edge), 1e-9);
  if (out <= span) return Math.round(3 + (3 * out) / span);
  return Math.round(Math.min(10, 6 + (4 * (out - span)) / width));
}

/** How much the body moved between two poses, in torso lengths (for "holding still"). */
export function movement(a, b) {
  const keys = [L_SH, R_SH, L_HIP, R_HIP, L_WR, R_WR, NOSE];
  const L = torso(a);
  return keys.reduce((s, k) => s + dist(a[k], b[k]), 0) / keys.length / L;
}

/** Hands far enough from where they were at address = the golfer moved to top/impact. */
export const handsMoved = (A, X) => dist(mid(A, L_WR, R_WR), mid(X, L_WR, R_WR)) / torso(A);
