// Show a left-handed golfer as a right-hander, or the other way round (Compare). No React in here, so
// flip.test.js can test it.

/** Landmark pairs that change places in a mirror. */
export const SWAP = [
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

const x = (p) => p && [-p[0], p[1]];
const ray = (r) => r && { ...r, p0: x(r.p0), u: x(r.u) };

/** A swing (keypoints in each photo, crop boxes and the club in clip pixels) in a mirror. */
export function flipped(s) {
  const keypoints = {};
  for (const [ph, kp] of Object.entries(s.keypoints)) {
    const k = kp.map((p) => p && [1 - p[0], p[1]]);
    for (const [a, b] of SWAP) [k[a], k[b]] = [k[b], k[a]];
    keypoints[ph] = k;
  }
  const crops = {};
  for (const [ph, c] of Object.entries(s.crops)) crops[ph] = [-c[2], c[1], -c[0], c[3]];
  const p = s.plane || {};
  const plane = { ...p, ball: x(p.ball), address: ray(p.address), back: ray(p.back), down: ray(p.down) };
  return { ...s, keypoints, crops, plane, lefty: !s.lefty, flipped: !s.flipped };
}
