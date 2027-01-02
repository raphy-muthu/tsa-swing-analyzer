// Port of the pose clean-up in swing/data.py: fill gaps, detect left-handers, mirror them.
// px[frame][landmark] = [x, y] pixels; a landmark MediaPipe missed is [NaN, NaN] or null.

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

const num = (v) => (v == null ? NaN : v);

/** Share of frames where MediaPipe found no golfer (Python checks the nose x). */
export const missingShare = (px) => px.filter((p) => Number.isNaN(num(p[0]?.[0]))).length / px.length;

/** Linear interpolation over frames with no pose, per landmark coordinate (numpy.interp:
 *  frames before the first / after the last detection take that detection's value). */
export function fillNans(px) {
  const n = px.length,
    nl = px[0].length;
  const out = px.map((p) => p.map((q) => [num(q?.[0]), num(q?.[1])]));
  for (let l = 0; l < nl; l++) {
    for (let c = 0; c < 2; c++) {
      const ok = [];
      for (let t = 0; t < n; t++) if (!Number.isNaN(out[t][l][c])) ok.push(t);
      if (!ok.length || ok.length === n) continue;
      let k = 0;
      for (let t = 0; t < n; t++) {
        if (!Number.isNaN(out[t][l][c])) continue;
        while (k < ok.length - 1 && ok[k + 1] < t) k++;
        const a = ok[k],
          b = ok[Math.min(k + 1, ok.length - 1)];
        if (t <= ok[0]) out[t][l][c] = out[ok[0]][l][c];
        else if (t >= ok[ok.length - 1]) out[t][l][c] = out[ok[ok.length - 1]][l][c];
        else out[t][l][c] = out[a][l][c] + ((out[b][l][c] - out[a][l][c]) * (t - a)) / (b - a);
      }
    }
  }
  return out;
}

/** Down-the-line: a right-hander's hands sit to the RIGHT of the hips at address. */
export function isLeftHanded(px) {
  const p = px.slice(0, Math.max(5, Math.floor(px.length / 10)));
  const mean = (idx) => {
    const v = p.flatMap((f) => idx.map((i) => f[i][0])).filter((x) => !Number.isNaN(x));
    return v.reduce((s, x) => s + x, 0) / v.length;
  };
  return mean([15, 16]) < mean([23, 24]);
}

/**
 * A left-hander's points flipped into a right-hander's: x mirrored in a frame w wide, left and right swapped.
 * @param {number[][][]} px frames x 33 x [x, y]
 * @param {number} w frame width in pixels
 */
export function mirror(px, w) {
  return px.map((p) => {
    const m = p.map(([x, y]) => [w - x, y]);
    for (const [a, b] of SWAP) [m[a], m[b]] = [m[b], m[a]];
    return m;
  });
}
