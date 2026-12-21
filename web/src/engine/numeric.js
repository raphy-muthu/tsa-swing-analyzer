// Small numeric helpers that copy numpy/scipy behavior exactly, so the JS engine gives the
// same numbers as the Python one (swing/*.py). Arrays are plain JS arrays of numbers.

export const median = (a) => {
  const s = [...a].sort((x, y) => x - y),
    n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};

/** numpy.percentile with the default linear interpolation. */
export const percentile = (a, q) => {
  const s = [...a].sort((x, y) => x - y);
  const pos = (q / 100) * (s.length - 1),
    lo = Math.floor(pos),
    hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
};

/** First index of the largest / smallest value (numpy.argmax / argmin). */
export const argmax = (a) => a.reduce((best, v, i) => (v > a[best] ? i : best), 0);
export const argmin = (a) => a.reduce((best, v, i) => (v < a[best] ? i : best), 0);

/** numpy.gradient on a 1-D array: central differences inside, one-sided at the ends. */
export function gradient(a) {
  const n = a.length;
  if (n < 2) return a.map(() => 0);
  return a.map((_, i) =>
    i === 0 ? a[1] - a[0] : i === n - 1 ? a[n - 1] - a[n - 2] : (a[i + 1] - a[i - 1]) / 2,
  );
}

/** numpy.convolve(a, k, "same") for an odd-length kernel no longer than a. */
export function convolveSame(a, k) {
  const h = (k.length - 1) / 2;
  return a.map((_, i) => {
    let s = 0;
    for (let j = 0; j < k.length; j++) {
      const idx = i + h - j;
      if (idx >= 0 && idx < a.length) s += a[idx] * k[j];
    }
    return s;
  });
}

/** Least-squares polynomial fit of ys at positions xs, evaluated at each of `at`. */
export function polyFitEval(xs, ys, deg, at) {
  const c = xs.reduce((s, x) => s + x, 0) / xs.length; // center for numerical stability
  const m = deg + 1;
  const A = Array.from({ length: m }, () => new Array(m + 1).fill(0));
  xs.forEach((x, i) => {
    const p = [1];
    for (let d = 1; d < m; d++) p.push(p[d - 1] * (x - c));
    for (let r = 0; r < m; r++) {
      for (let col = 0; col < m; col++) A[r][col] += p[r] * p[col];
      A[r][m] += p[r] * ys[i];
    }
  });
  for (let col = 0; col < m; col++) {
    // Gaussian elimination
    let piv = col;
    for (let r = col + 1; r < m; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    [A[col], A[piv]] = [A[piv], A[col]];
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const f = A[r][col] / A[col][col];
      for (let k = col; k <= m; k++) A[r][k] -= f * A[col][k];
    }
  }
  const coef = A.map((row, i) => row[m] / row[i]);
  return at.map((x) => coef.reduce((s, b, d) => s + b * (x - c) ** d, 0));
}

/** scipy.signal.savgol_filter(x, win, poly) on a 1-D array, default mode="interp":
 *  full windows use the centered least-squares fit; the first and last win/2 points come
 *  from one polynomial fitted to the first / last `win` points. win must be odd and <= x.length. */
export function savgol(x, win, poly) {
  const n = x.length,
    h = (win - 1) / 2;
  const pos = Array.from({ length: win }, (_, i) => i);
  const coeffs = pos.map(
    (j) =>
      polyFitEval(
        pos,
        pos.map((i) => (i === j ? 1 : 0)),
        poly,
        [h],
      )[0],
  );
  const out = new Array(n);
  for (let i = h; i < n - h; i++) {
    let s = 0;
    for (let j = 0; j < win; j++) s += coeffs[j] * x[i - h + j];
    out[i] = s;
  }
  const head = polyFitEval(pos, x.slice(0, win), poly, pos.slice(0, h));
  const tail = polyFitEval(pos, x.slice(n - win), poly, pos.slice(win - h));
  head.forEach((v, i) => {
    out[i] = v;
  });
  tail.forEach((v, i) => {
    out[n - h + i] = v;
  });
  return out;
}
