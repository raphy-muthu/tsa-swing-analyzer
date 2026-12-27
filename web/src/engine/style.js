// Match a golfer to the five tour pros who swing most like them, and move the scoring ranges part of the
// way toward those pros. Port of swing/style.py (read the "why" there). The pros' numbers are in
// pro-styles.json, which tools/export_practice_data.py writes from data/pro_styles.json.
import { median } from "./numeric.js";

const SEG = 60; // samples per swing part: address -> top -> impact -> finish
const EV = ["address", "top", "impact", "finish"];
const K = 5; // pros in the match: one pro's quirks shouldn't become your faults
const PULL = 0.5; // how far the ranges move toward the matched pros
const DEPTH_W = 0.3; // depth is the least reliable direction from one camera
const MOMENTS = [SEG / 2, SEG, SEG + SEG / 2, 2 * SEG + SEG / 2]; // halfway back, top, halfway down, through
const PERCENTILES = ["p2_5", "p15", "p50", "p85", "p97_5"];
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

/** One pose (33 [x, y, z]) at sample i of the swing clock: address 0, top 60, impact 120, finish 180. */
function poseAt(frames, ev, i) {
  const part = Math.min(2, Math.floor(i / SEG));
  const f0 = ev[EV[part]],
    f1 = ev[EV[part + 1]];
  const t = f0 + ((f1 - f0) * (i - part * SEG)) / SEG;
  const k = Math.min(Math.max(Math.floor(t), 0), frames.length - 2);
  const u = t - k;
  return Array.from({ length: 33 }, (_, j) =>
    [0, 1, 2].map((c) => frames[k][j * 3 + c] * (1 - u) + frames[k + 1][j * 3 + c] * u),
  );
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);

/** Swing shape: the hands at four moments, plus arm and leg length, all in torso lengths. */
export function features(doc) {
  const setup = poseAt(doc.frames, doc.events, 0);
  const torso = dist(mid(setup[11], setup[12]), mid(setup[23], setup[24]));
  const hands = MOMENTS.flatMap((i) => {
    const p = poseAt(doc.frames, doc.events, i);
    const [x, y, z] = mid(p[15], p[16]);
    return [x / torso, y / torso, (DEPTH_W * z) / torso];
  });
  const length = (...pairs) => pairs.reduce((s, [a, b]) => s + dist(setup[a], setup[b]), 0) / 2 / torso;
  return [
    ...hands,
    length([11, 13], [13, 15], [12, 14], [14, 16]),
    length([23, 25], [25, 27], [24, 26], [26, 28]),
  ];
}

/**
 * The pros who swing most like this golfer, and how far each tour range moves toward them.
 * @param {object|null} doc a 3D doc (world.js build3d)
 * @param {{pros: object[], global_p50: object}|null} pros pro-styles.json
 * @returns {{pros: {id: string, player: string, similarity: number}[], shift: Object<string, number>}|null}
 */
export function match(doc, pros) {
  if (!doc || !pros) return null;
  const f = features(doc);
  const n = pros.pros.length;
  const mean = f.map((_, c) => pros.pros.reduce((s, p) => s + p.features[c], 0) / n);
  const sd = f.map(
    (_, c) => Math.sqrt(pros.pros.reduce((s, p) => s + (p.features[c] - mean[c]) ** 2, 0) / n) + 1e-6,
  );
  const d = pros.pros.map((p) => Math.hypot(...f.map((v, c) => (p.features[c] - v) / sd[c])));
  const order = [];
  const seen = new Set(); // one swing per player
  for (const i of d.map((_, k) => k).sort((a, b) => d[a] - d[b])) {
    if (seen.has(pros.pros[i].player)) continue;
    seen.add(pros.pros[i].player);
    order.push(i);
    if (order.length === K) break;
  }
  const near = order.map((i) => pros.pros[i]);
  const typical = median(d); // how far apart two unrelated swings are
  const shift = {};
  for (const [m, p50] of Object.entries(pros.global_p50)) {
    const vals = near.map((p) => p.metrics[m]).filter((v) => v != null);
    if (vals.length) shift[m] = round(PULL * (median(vals) - p50), 4);
  }
  return {
    pros: near.map((p, i) => ({
      id: p.id,
      player: p.player,
      similarity: round(Math.max(0, 1 - d[order[i]] / (2 * typical)), 2),
    })),
    k: K,
    pull: PULL,
    n_pros: n,
    shift,
  };
}

/** Tour ranges moved toward the matched pros (every percentile by the same amount). */
export function shifted(ranges, m) {
  if (!m?.shift) return ranges;
  return Object.fromEntries(
    Object.entries(ranges).map(([key, r]) => {
      const dv = m.shift[key] ?? 0;
      return [
        key,
        { ...r, ...Object.fromEntries(PERCENTILES.filter((p) => p in r).map((p) => [p, r[p] + dv])) },
      ];
    }),
  );
}
