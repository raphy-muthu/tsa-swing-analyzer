// Where in a swing each measurement is taken, for the Analysis tab: tapping a number moves the
// video and the 3D figure to that moment. No React in here, so moments.test.js can test it.
//
// Two clocks: the video runs in milliseconds; the 3D figure runs on the "swing clock" s
// (0 address, 1 top, 2 impact, 3 finish), because two swings never take the same time.

const HEAD = 99; // the head's joint number in rig.js

// s: when it is measured. ids: the joints it is about (right-handed; lefties are mirrored).
export const FOCUS = {
  hip_bend: { s: 0, ids: [11, 12, 23, 24], what: "spine" },
  knee_bend: { s: 0, ids: [25, 26], what: "knees" },
  hip_depth: { s: 0, ids: [23, 24], what: "hips" },
  chest_over_toes: { s: 0, ids: [11, 12], what: "chest" },
  hand_reach: { s: 0, ids: [15, 16], what: "hands" },
  hand_height: { s: 0, ids: [15, 16], what: "hands" },
  spine_change_top: { s: 1, ids: [11, 12, 23, 24], what: "spine" },
  trail_elbow_top: { s: 1, ids: [14], what: "trail elbow" },
  trail_knee_change_top: { s: 1, ids: [26], what: "trail knee" },
  early_extension: { s: 2, ids: [23, 24], what: "hips" },
  spine_change_impact: { s: 2, ids: [11, 12, 23, 24], what: "spine" },
  head_rise_impact: { s: 2, ids: [HEAD], what: "head" },
  head_toward_ball_impact: { s: 2, ids: [HEAD], what: "head" },
  club_plane_back: { s: 0.5, ids: [15, 16], what: "hands" },
  club_plane_down: { s: 1.6, ids: [15, 16], what: "hands" },
};

export const MOMENTS = [
  { s: 0, phase: "setup", label: "Setup" },
  { s: 1, phase: "top", label: "Top" },
  { s: 2, phase: "impact", label: "Impact" },
];

const FINISH_MS = 500; // the finish isn't detected in the video; it comes about this long after impact

const knots = (ev) => [ev.address, ev.top, ev.impact, ev.impact + FINISH_MS];

/** Swing clock -> video time (ms). ev: the swing's event_ms. */
export function msAt(ev, s) {
  const k = knots(ev);
  const i = Math.max(0, Math.min(2, Math.floor(s)));
  return k[i] + (k[i + 1] - k[i]) * Math.max(0, Math.min(1, s - i));
}

/** Video time (ms) -> swing clock, held at 0 before address and at 3 after the finish. */
export function sAt(ev, ms) {
  const k = knots(ev);
  if (ms <= k[0]) return 0;
  for (let i = 0; i < 3; i++) if (ms <= k[i + 1]) return i + (ms - k[i]) / Math.max(1, k[i + 1] - k[i]);
  return 3;
}

/** The swing clock where a measurement was taken. The club's checkpoints are known to the frame. */
export function momentOf(swing, metric) {
  const spot = { club_plane_back: "back", club_plane_down: "down" }[metric];
  const f = swing?.plane?.[spot]?.f;
  const ef = swing?.event_frames;
  if (f != null && ef) {
    const [a, b, base] = spot === "back" ? [ef.address, ef.top, 0] : [ef.top, ef.impact, 1];
    if (b > a) return base + Math.max(0, Math.min(1, (f - a) / (b - a)));
  }
  return FOCUS[metric]?.s ?? 0;
}

/** The part of the clip worth replaying, in seconds: just before the takeaway to the finish. */
export function replayWindow(ev, duration) {
  const move = ev.takeaway ?? ev.address;
  const start = Math.max(0, Math.max(Math.min(ev.address, move - 600), move - 1500) - 200) / 1000;
  const end = (ev.impact + 1200) / 1000;
  return [start, Number.isFinite(duration) ? Math.min(duration, end) : end];
}

const digits = (v, unit) => {
  const t = unit === "°" ? Math.round(v).toString() : v.toFixed(2);
  return Number(t) === 0 ? t.replace("-", "") : t; // no "-0"
};

/** "33°" or "0.29": degrees as whole numbers, distances in torso lengths. */
export const showValue = (v, unit) => digits(v, unit) + (unit === "°" ? "°" : "");

/** "24° to 34°": the middle 70% of the pros. */
export const showRange = (m) => `${showValue(m.p15, m.unit)} to ${showValue(m.p85, m.unit)}`;

/** How far you are from the middle pro, in words. Distances are a share of your torso length. */
export function gapText(m) {
  const gap = Math.abs(m.value - m.p50);
  const size = m.unit === "°" ? `${Math.round(gap)}°` : `${Math.round(gap * 100)}% of your torso length`;
  return `You're about ${size} away from that.`;
}
