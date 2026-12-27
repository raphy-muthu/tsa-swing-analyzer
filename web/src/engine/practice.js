// Practice ladders: how a measured fault turns into practice. JavaScript port of swing/practice.py.
//
// Each fault family has a 4-rung ladder from easy to realistic: 1 Hold, 2 Slow, 3 70%, 4 Full.
// Severity sets the starting rung, and the check swing decides moving up a rung next time.
// The drills and their text come from practice-data.json, which tools/export_practice_data.py
// writes from the Python files. Edit drills there, not here.
import DATA from "./practice-data.json" with { type: "json" };

/** Rung number -> level name shown to the golfer ({1: "Hold", 2: "Slow", 3: "70%", 4: "Full"}). */
export const RUNGS = Object.fromEntries(Object.entries(DATA.rungs).map(([k, v]) => [Number(k), v]));
/** A check swing at or below this urgency (and better than before) passes. */
export const TARGET = DATA.target;
/** Fault families: label, TPI name, the metrics in the family, and why it matters. */
export const FAMILIES = DATA.families;
/** Metric key -> its family key. */
export const FAMILY_OF = Object.fromEntries(
  Object.entries(FAMILIES).flatMap(([fam, d]) => d.metrics.map((m) => [m, fam])),
);

/** A fresh copy of one drill, so a caller can change it without changing the table. */
export const drillById = (id) => structuredClone(DATA.drills[id]);
/** The "New target every ball" drill used at rung 4 of every ladder. */
export const MIXED = () => drillById(DATA.mixed);

/**
 * URL-safe id from a drill name: "Post up at impact" -> "post-up-at-impact".
 * @param {string} name
 */
export function slug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Builds a drill object with the same fields as swing/practice.py's drill().
 * @param {string} check "live" (the phone checks it), "self" (the prop tells you) or "checkin" (film after)
 */
export function drill(name, setup, move, cue, good, bad, dose, minutes, check) {
  return { id: slug(name), name, setup, move, cue, good, bad, dose, minutes, check, gear: [], media: null };
}

/**
 * The 4 rungs for one fault, using the direction-specific drills where they differ.
 * @param {string} family family key, e.g. "early_extension"
 * @param {string} [metric] metric key
 * @param {number} [side] -1 below the pro range, +1 above it, 0 in range
 * @returns {Record<number, object[]>} rung -> drills
 */
export function ladder(family, metric = null, side = 0) {
  const out = {};
  for (const [r, ids] of Object.entries(DATA.ladders[family])) out[Number(r)] = ids.map(drillById);
  const variant = DATA.variants[metric]?.[String(side)] || {};
  for (const [r, ids] of Object.entries(variant)) out[Number(r)] = ids.map(drillById);
  return out;
}

/** Every distinct drill, by id (ladders, direction variants and the range drills). */
export function allDrills() {
  return Object.fromEntries(Object.keys(DATA.drills).map((id) => [id, drillById(id)]));
}

/** The one-line hint for a direction, when the same ladder serves both directions. */
export const directionHint = (metric, side) => DATA.direction_hints[metric]?.[String(side)] ?? null;

/**
 * Where a fault's ladder starts: severe (7+) at Hold, anything else at Slow.
 * @param {number} urgency 1-10
 */
export const startRung = (urgency) => (urgency >= 7 ? 1 : 2);

/** Which way a scored metric is off: -1 below the pro band, +1 above it. */
export const sideOf = (m) => (m.value < m.p15 ? -1 : 1);

/**
 * The focus metric and its family from a scored session.
 * @param {{fix_first: object|null}} score output of scoring.score()
 * @returns {object|null} {metric, label, urgency, issue, family, side, style_note}
 */
export function focusFromScore(score) {
  const ff = score.fix_first;
  if (!ff) return null;
  return {
    metric: ff.key,
    label: ff.label,
    urgency: ff.urgency,
    issue: ff.issue,
    family: FAMILY_OF[ff.key],
    side: sideOf(ff),
    style_note: ff.style_note ?? null,
  };
}

/**
 * Highest check swing score that passes: TARGET for a fault that started above it, else 3 (back in
 * the pro range). A fault that started at 4 has to change to pass.
 */
export const passTarget = (startUrgency) => (startUrgency > TARGET ? TARGET : 3);

/** Did the check swing reach its goal? The goal on screen comes from the same passTarget. */
export const passed = (checkinUrgency, startUrgency) => checkinUrgency <= passTarget(startUrgency);

/**
 * Short coaching copy for one measurement in one direction (port of content.coach).
 * @returns {{short: string|null, goal: string|null, causes: string[], cost: string|null,
 *   pro_line: string|null, why: string|null}}
 */
export function coach(key, side) {
  const c = DATA.content;
  return {
    short: c.short[key]?.[String(side)] ?? null,
    goal: c.goal[key]?.[String(side)] ?? null,
    causes: c.causes[key]?.[String(side)] ?? [],
    cost: c.costs[key]?.[String(side)] ?? null,
    pro_line: c.pro_line[key] ?? null,
    why: c.why[key] ?? null,
  };
}

/** One line on what the typical pro does for a measurement. */
export const proLine = (key) => DATA.content.pro_line[key] ?? null;

/** Swing check result line for a metric: [passed line, not-yet line]. Setup metrics share one pair. */
export const checkLines = (key) => DATA.content.check_lines[key] ?? DATA.content.setup_lines;

/** The range session's own drills (warm-up, play holes, target window), by role. */
export const rangeDrill = (role) => drillById(DATA.range_drills[role]);

/** Bucket names and their ball counts. */
export const BUCKETS = DATA.buckets;

/** "What it costs" line for a fault in one direction, or null. */
export const cost = (metric, side) => DATA.content.costs[metric]?.[String(side)] ?? null;

/** The landmark each measurement is about (plan.JOINT), for the 3D view. */
export const JOINT = DATA.joint;

/** The tour ranges every score is measured against (data/ranges.json). */
export const RANGES = DATA.ranges;
/** The typical pro skeleton at each swing event (data/pro_pose.json). */
export const PRO_POSE = DATA.pro_pose;

/**
 * The one-line, second-person headline for a scored metric (port of plan.headline), e.g.
 * "Your hips move toward the ball through impact." Falls back to the metric's issue text.
 */
export function headline(m) {
  const side = m.value < m.p15 ? -1 : 1;
  const h = DATA.content.headlines[m.key]?.[String(side)];
  if (h) return h;
  const t = m.issue || m.label;
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() + ".";
}

/** Headline for a (metric, side) pair, or null (used for "other directions" in the library). */
export const headlineFor = (metric, side) => DATA.content.headlines[metric]?.[String(side)] ?? null;

/** A copy of the drill with its right/wrong diagram paths attached (port of common.with_media). */
export function withMedia(d) {
  const out = { ...d };
  const dg = d.id ? DATA.diagrams[d.id] : null;
  if (dg) out.diagram = { ...dg, right: "/" + dg.right, wrong: dg.wrong ? "/" + dg.wrong : null };
  return out;
}

/** Which ladder (family, metric, side) pairs have direction-specific drills. */
export const hasVariant = (metric, side) => !!DATA.variants[metric]?.[String(side)];

/** Every direction variant as [metric, side, {rung: [drill]}]. */
export function variants() {
  return Object.entries(DATA.variants).flatMap(([metric, bySide]) =>
    Object.entries(bySide).map(([side, rungs]) => [
      metric,
      Number(side),
      Object.fromEntries(Object.entries(rungs).map(([r, ids]) => [Number(r), ids.map(drillById)])),
    ]),
  );
}

/** Family keys in the order of practice.LADDERS (the drill page lists "used in" this way). */
export const LADDER_FAMILIES = Object.keys(DATA.ladders);

/** The family's own ladder (no direction variants): {rung: [drill]}. */
export const familyLadder = (family) => ladder(family);
