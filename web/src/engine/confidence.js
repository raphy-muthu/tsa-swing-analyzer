// How far to trust one swing's numbers: high, medium or low, with what to change next time.
// JavaScript port of swing/confidence.py; the fixture confidence.json keeps them equal.
// The live camera check (camcheck.js) uses the same angle limits before the swing is filmed.

/** Sideways ankle gap at setup, in torso lengths, with the camera 20 / 30 degrees off the target line. */
export const ANGLE_OK = [-0.21, 0.28];
const ANGLE_USABLE = [-0.34, 0.4];
const MIN_TORSO_PX = 60;
const MIN_FPS = 50;
const MAX_MISSING = 0.1;
const POINTS = [11, 12, 23, 24, 27, 28]; // both shoulders, hips and ankles

export const REASONS = {
  angle: "The camera wasn't straight behind your hands.",
  sound: "No ball sound, so impact is estimated from your hands.",
  fps: "Slow frame rate. Film in slow motion if your phone can.",
  size: "You're small in the picture. Move the phone closer.",
  missing: "Your body was hidden in some frames.",
  agree: "Your swings didn't all show the same fault.",
};

/**
 * The ankle gap that shows the camera angle. Mirroring cancels out, so left-handers need no special case.
 * @param {([number, number]|null)[]} points 33 points as a share of the picture
 * @param {number} width picture width in pixels
 * @param {number} height picture height in pixels
 * @returns {{gap: number, torso: number}|null} gap in torso lengths, torso in pixels
 */
export function ankleGap(points, width, height) {
  const need = POINTS.map((i) => points?.[i]);
  if (need.some((p) => !p)) return null;
  const [sh1, sh2, hp1, hp2, an1, an2] = need;
  const torso = Math.hypot(
    ((sh1[0] + sh2[0] - hp1[0] - hp2[0]) / 2) * width,
    ((sh1[1] + sh2[1] - hp1[1] - hp2[1]) / 2) * height,
  );
  return torso ? { gap: ((an1[0] - an2[0]) * width) / torso, torso } : null;
}

const within = (x, [lo, hi]) => x >= lo && x <= hi;

/**
 * The label for one saved swing. One thing wrong is medium; two, or a camera over 30 degrees off, is low.
 * @returns {{level: "high"|"medium"|"low", reasons: string[]}|null}
 */
export function ofSwing(doc) {
  if (!doc?.score) return null;
  const issues = [];
  let badAngle = false;
  const box = doc.crops?.setup;
  const got = box && ankleGap(doc.keypoints?.setup, box[2] - box[0], box[3] - box[1]);
  if (got) {
    if (!within(got.gap, ANGLE_OK)) {
      issues.push("angle");
      badAngle = !within(got.gap, ANGLE_USABLE);
    }
    if (got.torso < MIN_TORSO_PX) issues.push("size");
  }
  if (doc.impact_source !== "audio") issues.push("sound");
  if (doc.fps && doc.fps / (doc.stride || 1) < MIN_FPS) issues.push("fps");
  if ((doc.missing || 0) > MAX_MISSING) issues.push("missing");
  const level = !issues.length ? "high" : badAngle || issues.length > 1 ? "low" : "medium";
  return { level, reasons: issues.map((i) => REASONS[i]) };
}

/** The label for a session: its typical swing's, one step lower when the swings disagree on what to fix. */
export function ofSession(typical, swings) {
  const label = ofSwing(typical);
  if (!label || swings.length < 2) return label;
  const firsts = new Set(swings.filter((s) => s.score).map((s) => s.score.fix_first?.key ?? null));
  if (firsts.size < 2) return label;
  return {
    level: { high: "medium", medium: "low", low: "low" }[label.level],
    reasons: [...label.reasons, REASONS.agree],
  };
}
