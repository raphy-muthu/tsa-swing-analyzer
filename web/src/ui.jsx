// Small shared pieces for the older screens (the live camera check and the 3D viewer) and the
// link from a measurement to its drills. The Daylight screens use kit.jsx instead.

// ---------------------------------------------------------------- score tiers
// Lower is better. 1-3 pro range (circle), 4-6 unusual (square), 7-10 far off (double square).
export const tier = (s) => (s <= 3 ? "good" : s <= 6 ? "warn" : "bad");
const tierWord = (s) => (s <= 3 ? "Pro range" : s <= 6 ? "Unusual" : "Far off");

/** A score in its tier's shape. Shape, not just colour, so it reads in sunlight and for colour-blind golfers. */
export function ScoreMark({ score, size = 34 }) {
  if (score == null)
    return (
      <span className="mark-empty" style={{ width: size, height: size }}>
        –
      </span>
    );
  const t = tier(score);
  const bw = Math.max(1.5, size * 0.075);
  return (
    <span
      className={`mark mark-${t}`}
      role="img"
      aria-label={`Score ${score}, ${tierWord(score).toLowerCase()}`}
      style={{
        width: size,
        height: size,
        borderWidth: bw,
        borderRadius: t === "good" ? "50%" : size * 0.26,
        fontSize: size * (t === "bad" ? 0.44 : 0.57),
        "--inner": `${bw * 1.6}px`,
        "--inner-r": `${size * 0.18}px`,
        "--bw": `${bw * 0.85}px`,
      }}
    >
      {score}
    </span>
  );
}

// metric key -> drill family (mirrors swing/practice.py FAMILIES)
const FAMILY_OF = {
  hip_bend: "address",
  knee_bend: "address",
  hip_depth: "address",
  chest_over_toes: "address",
  hand_reach: "arm_hang",
  hand_height: "arm_hang",
  spine_change_top: "backswing_posture",
  trail_knee_change_top: "backswing_posture",
  trail_elbow_top: "trail_arm",
  early_extension: "early_extension",
  spine_change_impact: "early_extension",
  head_rise_impact: "head",
  head_toward_ball_impact: "head",
  club_plane_down: "swing_plane",
  club_plane_back: "swing_plane",
};
// The Drills tab's fault page for a measurement.
export const drillsHref = (key) => `#/drills/${FAMILY_OF[key]}?metric=${key}`;

export const Loading = () => <p className="loading">Loading…</p>;
export const ErrorNote = ({ error }) => (
  <p className="error-note" role="alert">
    {String(error?.message || error)}
  </p>
);
