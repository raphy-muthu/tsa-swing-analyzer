// Where the golfers stand in their photos, and which part of each photo Compare shows. No React in here,
// so framing.test.js can test it.
import { SWAP } from "./flip.js";

const PRO_EVENT = {
  setup: "address",
  top: "top",
  impact: "impact",
  plane_back: "mid_backswing",
  plane_down: "mid_downswing",
};
/** Which joints the lines connect. */
export const BONES = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 31],
  [28, 32],
  [27, 29],
  [28, 30],
];
const mid = (p, a, b) => [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2];
export const hip = (p) => mid(p, 23, 24);
export const chest = (p) => mid(p, 11, 12);
export const toes = (p) => mid(p, 31, 32);
export const hands = (p) => mid(p, 15, 16);
export const ankles = (p) => mid(p, 27, 28);
export const headPt = (p) => [
  (p[7][0] + p[8][0]) * 0.3 + p[0][0] * 0.4,
  (p[7][1] + p[8][1]) * 0.3 + p[0][1] * 0.4,
];

/**
 * You and the typical pro at one phase, in the photo's pixels. Y: you now, YA: you at address,
 * G: the pro now, GA: the pro at address. The pro is your size and stands on your feet.
 */
export function place(s, pro, phase, size) {
  const [W, H] = size;
  const px = (k) => k.map((q) => (q ? [q[0] * W, q[1] * H] : null));
  const Y = px(s.keypoints[phase]);
  let YA = px(s.keypoints.setup); // your address pose, mapped into this phase's picture
  if (phase !== "setup") {
    const c = s.crops;
    if (c?.setup && c?.[phase]) {
      const [ax0, ay0, ax1, ay1] = c.setup,
        [bx0, by0, , by1] = c[phase];
      const sc = H / (by1 - by0);
      YA = s.keypoints.setup.map((q) =>
        q ? [(ax0 + q[0] * (ax1 - ax0) - bx0) * sc, (ay0 + q[1] * (ay1 - ay0) - by0) * sc] : null,
      );
    } else {
      // older sessions: line up by the feet, scaled by the trail shin
      const shin = (p) => Math.hypot(p[26][0] - p[28][0], p[26][1] - p[28][1]);
      const k = shin(Y) / shin(YA),
        fa = toes(YA),
        fb = toes(Y);
      YA = YA.map((q) => (q ? [(q[0] - fa[0]) * k + fb[0], (q[1] - fa[1]) * k + fb[1]] : null));
    }
  }
  // the typical pro at this phase, scaled by your head-to-toe height at address, standing on your feet
  const lefty = YA[0][0] < hip(YA)[0];
  const prep = (p) => {
    let q = p.map((x) => [lefty ? -x[0] : x[0], x[1]]);
    if (lefty) {
      q = q.slice();
      SWAP.forEach(([a, b]) => {
        [q[a], q[b]] = [q[b], q[a]];
      });
    }
    return q;
  };
  const PA = prep(pro.address),
    PE = prep(pro[PRO_EVENT[phase]]);
  const k = (toes(YA)[1] - headPt(YA)[1]) / (toes(PA)[1] - headPt(PA)[1]);
  const t0 = toes(PE),
    t1 = toes(Y);
  const stand = (q) => [(q[0] - t0[0]) * k + t1[0], (q[1] - t0[1]) * k + t1[1]];
  return { Y, YA, G: PE.map(stand), GA: PA.map(stand) };
}

/** The ball in the photo's pixels (known when the club was found), or null. */
export function ballAt(s, phase, H) {
  const c = s.crops?.[phase],
    b = s.plane?.ball;
  return c && b ? [((b[0] - c[0]) * H) / (c[3] - c[1]), ((b[1] - c[1]) * H) / (c[3] - c[1])] : null;
}

const around = (pts) => {
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

const MIN_SHAPE = 0.6; // width / height: no slimmer than this when the photos allow it

/**
 * The part of each photo to show, [x, y, w, h], so that both golfers are the same size with their feet in
 * the same place, nobody is cut off, and neither panel runs past the edge of its photo. When the photos can't give
 * all of that, feet and size give way by a few percent.
 * you, them: from place(), with size = the photo's [w, h]. them: null for the drawn pro. ball: yours, or null.
 */
export function frameBoth(you, them, ball) {
  // the other golfer's photo laid over yours: their x -> yours
  const tall = (p) => toes(p.YA)[1] - headPt(p.YA)[1];
  const k = them ? tall(them) / tall(you) : 1;
  const f = toes(you.YA),
    t = them ? toes(them.YA) : f;
  const toYou = (p) => [(p[0] - t[0]) / k + f[0], (p[1] - t[1]) / k + f[1]];

  const other = them ? them.Y.filter(Boolean).map(toYou) : you.G;
  const body = around([...you.Y.filter(Boolean), ...other]);
  const [x0, y0, x1, y1] = around([...you.Y, ...other, ball].filter(Boolean));
  const h = y1 - y0;
  let box = [x0 - 0.1 * h, y0 - 0.15 * h, x1 + 0.1 * h, y1 + 0.08 * h]; // more on top: hair and hats
  const spare = MIN_SHAPE * (box[3] - box[1]) - (box[2] - box[0]);
  if (spare > 0) box = [box[0] - spare / 2, box[1], box[2] + spare / 2, box[3]];

  // stay inside both photos, sliding sideways before shrinking, but never cut into a body
  const [a, b] = them
    ? [toYou([0, 0]), toYou(them.size)]
    : [
        [-Infinity, -Infinity],
        [Infinity, Infinity],
      ];
  const lo = [Math.max(0, a[0]), Math.max(0, a[1])],
    hi = [Math.min(you.size[0], b[0]), Math.min(you.size[1], b[1])];
  const slide = Math.max(0, lo[0] - box[0]) - Math.max(0, box[2] - hi[0]);
  box[0] += slide;
  box[2] += slide;
  box = [
    Math.min(body[0], Math.max(lo[0], box[0])),
    Math.min(body[1], Math.max(lo[1], box[1])),
    Math.max(body[2], Math.min(hi[0], box[2])),
    Math.max(body[3], Math.min(hi[1], box[3])),
  ];
  const [x, y, w, tallness] = [box[0], box[1], box[2] - box[0], box[3] - box[1]];
  const frame = [x, y, w, tallness];
  return {
    you: settle(frame, you),
    them: them ? settle([(x - f[0]) * k + t[0], (y - f[1]) * k + t[1], w * k, tallness * k], them) : frame,
  };
}

/** Nudge a frame that still hangs over an edge back into its own photo, keeping that golfer in it. */
function settle([x, y, w, h], { Y, size: [W, H] }) {
  // joints guessed outside the photo (feet the camera missed) can't be shown
  const seen = Y.filter(Boolean).map((p) => [Math.max(0, Math.min(W, p[0])), Math.max(0, Math.min(H, p[1]))]);
  const [x0, y0, x1, y1] = around(seen);
  const s = Math.min(1, W / w, H / h); // taller than the whole photo: zoom in a touch
  const along = (at, len, a, b, max) => Math.max(0, b - len, Math.min(max - len, a, at));
  const [nw, nh] = [w * s, h * s];
  return [along(x + (w - nw) / 2, nw, x0, x1, W), along(y + (h - nh) / 2, nh, y0, y1, H), nw, nh];
}
