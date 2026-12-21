// Port of swing/scoring.py: urgency 1 (matches the pros) to 10 (far outside the pro range).
//   middle 70% of pros (p15-p85): 1 at the median -> 3 at the edge
//   outer pros (p2.5-p15, p85-p97.5): 3 -> 6;  beyond almost every pro: 6 -> 10
// Phase score = worst metric in that phase; overall = worst phase.

// key: [label, phase, unit, too-low text, too-high text, priority (lower = fix first when tied)]
export const METRICS = {
  hip_bend: ["Hip bend", "setup", "°", "too upright at address", "bent over too far", 1],
  knee_bend: ["Knee bend", "setup", "°", "legs too straight", "squatting too much", 2],
  hip_depth: ["Hip depth", "setup", "torso", "hips not back enough", "hips pushed too far back", 3],
  chest_over_toes: [
    "Chest over toes",
    "setup",
    "torso",
    "chest behind the toes",
    "chest too far over the toes",
    4,
  ],
  hand_reach: ["Hand reach", "setup", "torso", "hands too close to body", "reaching for the ball", 5],
  hand_height: ["Hand height", "setup", "torso", "hands too low", "hands too high", 6],
  spine_change_top: [
    "Spine angle at top",
    "top",
    "°",
    "standing up in the backswing",
    "bending over more in the backswing",
    8,
  ],
  trail_elbow_top: ["Trail elbow at top", "top", "torso", "trail elbow pinned low", "flying trail elbow", 9],
  trail_knee_change_top: [
    "Trail knee at top",
    "top",
    "°",
    "trail knee straightening",
    "trail knee bending more",
    10,
  ],
  early_extension: [
    "Early extension",
    "impact",
    "torso",
    "hips moving away from ball",
    "hips thrusting toward ball",
    7,
  ],
  spine_change_impact: [
    "Spine angle at impact",
    "impact",
    "°",
    "standing up through impact",
    "bending over more at impact",
    11,
  ],
  head_rise_impact: ["Head height at impact", "impact", "torso", "head dropping", "head rising", 12],
  head_toward_ball_impact: [
    "Head in/out at impact",
    "impact",
    "torso",
    "head moving away from ball",
    "head moving toward ball",
    13,
  ],
  // From the club shaft (swing/club.py, not ported yet), not the pose; missing when the club can't be seen.
  club_plane_back: [
    "Club plane going back",
    "top",
    "°",
    "club too flat going back",
    "club too steep going back",
    14,
  ],
  club_plane_down: [
    "Club plane coming down",
    "impact",
    "°",
    "club stuck under the plane",
    "club coming over the top",
    7.5,
  ],
};
export const OPTIONAL = new Set(["club_plane_back", "club_plane_down"]);
export const PHASES = ["setup", "top", "impact"];

// A flying trail elbow is "not necessarily a fault" (-1); a pinned-low one is a style (-3).
const RANK_DISCOUNT = { trail_elbow_top: { 1: 1, "-1": 3 } };
const STYLE_NOTES = {
  trail_elbow_top: "Many good players swing this way. Work on it only if nothing bigger is flagged.",
};

/** Half-up rounding (4.5 -> 5), the same as Math.round for these positive scores. */
export const roundScore = (u) => Math.floor(u + 0.5);

/** Unrounded urgency and side (-1 too low, +1 too high, 0 inside the middle 70%). */
export function urgencyRaw(v, r) {
  const lo = r.p15,
    mid = r.p50,
    hi = r.p85,
    xlo = r.p2_5,
    xhi = r.p97_5,
    noise = r.noise || 0;
  const width = Math.max(hi - lo, 1e-9);
  if (v >= lo && v <= hi) {
    const half = v < mid ? mid - lo : hi - mid;
    return [1 + 2 * Math.min(1, Math.abs(v - mid) / Math.max(half, 1e-9)), 0];
  }
  const side = v < lo ? -1 : 1;
  const edge = side < 0 ? lo : hi,
    extreme = side < 0 ? xlo : xhi;
  const out = Math.max(0, Math.abs(v - edge) - noise);
  const span = Math.max(Math.abs(extreme - edge), 1e-9);
  if (out <= span) return [3 + (3 * out) / span, side];
  return [Math.min(10, 6 + (4 * (out - span)) / width), side];
}

/** m: {metricKey: value}. Per-metric, per-phase and overall urgency, plus the fix-first fault. */
export function score(m, ranges) {
  const present = Object.entries(METRICS).filter(([key]) => m[key] != null && ranges[key]); // club metrics: only when seen
  const items = present.map(([key, [label, phase, unit, lowTxt, highTxt, priority]]) => {
    const r = ranges[key];
    const [u, side] = urgencyRaw(m[key], r);
    const urgency = roundScore(u);
    const dSide = m[key] < r.p15 ? -1 : m[key] > r.p85 ? 1 : 0;
    const d = (RANK_DISCOUNT[key] || {})[dSide] || 0;
    return {
      key,
      label,
      phase,
      unit,
      value: m[key],
      p15: r.p15,
      p50: r.p50,
      p85: r.p85,
      urgency,
      urgency_raw: Math.round(u * 100) / 100,
      priority,
      issue: side === 0 ? null : side < 0 ? lowTxt : highTxt,
      rank_urgency: Math.max(1, urgency - d),
      style_note: d ? STYLE_NOTES[key] : null,
    };
  });
  const phases = Object.fromEntries(
    PHASES.map((p) => [p, Math.max(...items.filter((i) => i.phase === p).map((i) => i.rank_urgency))]),
  );
  const ranked = items
    .filter((i) => i.urgency > 3)
    .sort((a, b) => b.rank_urgency - a.rank_urgency || a.priority - b.priority);
  return {
    metrics: items,
    phases,
    overall: Math.max(...Object.values(phases)),
    fix_first: ranked[0] || null,
    ranked: ranked.map((i) => i.key),
  };
}
