// Range sessions: 1-2 filmed swings + a bucket of balls -> a full coaching session.
// JavaScript port of swing/range.py; tests compare it with Python's output (engine.test.js).
//
// Every ball in the bucket is assigned to a block:
//   warm-up -> (hold drill, no balls, if severe) -> drill block -> feel block -> check swing
//   -> random targets -> holes
// Practice climbs from blocked/easy to random/realistic inside one session, the check swing
// re-measures the focus and adapts the rest, and the holes make the last balls count like real shots.
import * as P from "./practice.js";
import { METRICS } from "./scoring.js";

export const BUCKETS = P.BUCKETS;
export const CLUBS = ["driver", "wood", "iron", "wedge"];
export const SETUP_FAMILIES = ["address", "arm_hang"]; // faults measured at setup, where posture changes with the club

/**
 * A caution when a setup fault was filmed with a shorter club than the pros used, else null.
 * All 193 tour swings are drivers; with a shorter club everyone bends more and stands closer.
 * @param {object|null} focus
 * @param {string|null} [club] one of CLUBS
 * @returns {string|null}
 */
export function clubNote(focus, club) {
  if (!focus || !club || club === "driver" || !SETUP_FAMILIES.includes(focus.family)) return null;
  const a = club === "iron" ? "an" : "a";
  return `The pros here hit driver. With ${a} ${club} you naturally bend more and stand closer.`;
}

/**
 * Number of balls in a bucket: a name (small/medium/large) or a count from 10 to 200.
 * @param {string|number} bucket
 * @returns {number}
 */
export function ballsIn(bucket) {
  if (Object.hasOwn(BUCKETS, bucket)) return BUCKETS[bucket];
  const n = Number(bucket);
  if (!Number.isInteger(n) || n < 10 || n > 200) throw new RangeError("A bucket is 10 to 200 balls");
  return n;
}

/**
 * Picks the session's focus from the scored swings. The top-ranked measurement outside the pro range
 * (after the style discount) becomes the focus. Thin evidence (a 4 on one swing, or swings that
 * disagree) still gets coached, with a one-line warning.
 * @param {object} sessionScore scoring.score() of the median swing
 * @param {object[]} swingScores one scoring.score() per filmed swing
 * @returns {[object|null, string, string|null]} [focus, reason ("fault" or "in_range"), warning]
 */
export function chooseFocus(sessionScore, swingScores) {
  const by = Object.fromEntries(sessionScore.metrics.map((m) => [m.key, m]));
  for (const key of sessionScore.ranked) {
    const m = by[key];
    const u = m.rank_urgency ?? m.urgency; // a pinned-low elbow isn't a fault
    if (u < 4) continue;
    const per = swingScores.flatMap((s) => s.metrics.filter((x) => x.key === key)); // swings that measured it
    const flagged = per.filter((x) => x.urgency >= 4);
    let warning = null;
    if (per.length >= 2 && flagged.length < per.length) {
      warning =
        `Only ${flagged.length} of your ${per.length} swings showed this. ` +
        "Working on it anyway; the swing check will tell you more.";
    } else if (per.length === 1 && u === 4) {
      warning =
        "This is just outside the pro range on one swing. " +
        "Working on it anyway; the swing check will tell you more.";
    }
    return [P.focusFromScore({ fix_first: m }), "fault", warning];
  }
  return [null, "in_range", null];
}

/**
 * "Practice this": the focus is the fault the golfer picked. Uses the named measurement, else the
 * family's worst one in the latest swings.
 * @returns {[object, "chosen", string|null]}
 */
export function focusFor(sessionScore, family, metric = null) {
  const fam = P.FAMILIES[family];
  const by = Object.fromEntries(sessionScore.metrics.map((m) => [m.key, m]));
  const keys = (fam.metrics.includes(metric) ? [metric] : fam.metrics).filter((k) => k in by);
  if (!keys.length) {
    // club metrics: the club wasn't clear enough to measure; practice it anyway
    const k = fam.metrics[0];
    return [
      { metric: k, label: METRICS[k][0], urgency: 0, issue: null, family, side: 0, style_note: null },
      "chosen",
      "Your swings didn't show the club clearly enough to measure this. " +
        "The drills still work; film in good light to measure it.",
    ];
  }
  // Highest urgency; on a tie the lower priority number wins; on a full tie the first one (like max()).
  let m = by[keys[0]];
  for (const k of keys.slice(1)) {
    const x = by[k];
    const [ux, um] = [x.rank_urgency ?? x.urgency, m.rank_urgency ?? m.urgency];
    if (ux > um || (ux === um && -x.priority > -m.priority)) m = x;
  }
  const f = P.focusFromScore({ fix_first: m });
  if (m.urgency <= 3) f.side = 0; // in range: no direction to correct, use the family's main ladder
  const warning =
    m.urgency > 3
      ? null
      : `Your ${m.label.toLowerCase()} is already in the pro range (${m.urgency}). ` +
        "You can still practice it to keep it there.";
  return [f, "chosen", warning];
}

/**
 * Results for the summary screen. Logging balls is optional: a block marked done with nothing
 * logged counts as played, with no pass/fail.
 */
export function summarize(plan, progress, check) {
  const rows = [];
  let used = 0;
  const count = Math.min(plan.blocks.length, progress.length);
  for (let i = 0; i < count; i++) {
    const [b, p] = [plan.blocks[i], progress[i]];
    const n = p.hits + p.misses;
    const logged = n > 0;
    used += logged ? n : p.done ? b.balls : 0;
    const target = b.kind === "drill" ? 0.8 : b.kind === "feel" ? 0.7 : 0.6; // block goals: 8, 7, 6 of 10
    rows.push({
      id: b.id ?? null,
      title: b.title,
      kind: b.kind,
      balls: b.balls,
      level: b.level ?? null,
      done: p.done,
      logged,
      feel: p.feel ?? null,
      hits: p.hits,
      n,
      met: logged ? p.hits / n >= target : null,
    });
  }
  const out = { blocks: rows, balls_used: used };
  if (plan.focus) {
    out.goal_met = check ? check.passed : null;
    const r = nextRung(plan, check);
    out.next_rung = r;
    out.next_level = P.RUNGS[r];
  } else {
    const t = rows.filter((r) => (r.kind === "routine" || r.kind === "random") && r.logged);
    const h = t.reduce((a, r) => a + r.hits, 0);
    const n = t.reduce((a, r) => a + r.n, 0);
    out.goal_met = n ? h / n >= 0.6 : null;
    out.target_hits = h;
    out.target_n = n;
  }
  return out;
}

/** Python's round(): halves go to the even number (round(2.5) == 2), unlike Math.round. */
export function pyRound(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/**
 * Splits `total` balls by weights: at least 1 each, summing exactly to total.
 * Rounding leftovers go to the biggest block.
 */
export function split(total, parts) {
  const w = parts.reduce((a, p) => a + p, 0);
  const out = parts.map((p) => Math.max(1, pyRound((total * p) / w)));
  out[out.indexOf(Math.max(...out))] += total - out.reduce((a, x) => a + x, 0);
  return out;
}

/**
 * One block of the session.
 * @param {number|null} rung ladder level 1-4 (shown to the golfer as a level name)
 * @param {object|null} fork for the check swing: what happens to the rest of the session on pass / fail
 */
export function block(kind, title, balls, goal, steps = [], rung = null, note = null, fork = null) {
  return { kind, title, balls, goal, steps: [...steps], rung, level: P.RUNGS[rung] ?? null, note, fork };
}

/** The last block: play imaginary holes, 2 balls each (tee shot, then approach). */
export function gameBlock(balls) {
  const holes = Math.max(2, Math.floor(balls / 2));
  const g = P.rangeDrill("game");
  g.name = `Play ${holes} holes`;
  return block(
    "game",
    `Play ${holes} holes`,
    balls,
    `Hit ${holes} of ${holes * 2} fairways and greens`,
    [g],
    4,
  );
}

/** Gives every block a stable id (kind-position) the app uses to save progress per block. */
function withIds(plan) {
  plan.blocks.forEach((b, i) => (b.id = `${b.kind}-${i}`));
  return plan;
}

/**
 * Turns a bucket into the session's blocks, in order, with a ball count on each.
 * @param {object|null} focus from chooseFocus (null = a target session)
 * @param {string|number} bucket
 * @param {number|null} ladderRung where this fault's ladder stood last time, if worked on before
 */
export function build(focus, bucket, ladderRung = null) {
  const n = ballsIn(bucket);
  if (focus == null) {
    const [warm, routine, random, game] = split(n, [0.15, 0.3, 0.25, 0.3]);
    return withIds({
      bucket,
      total: n,
      focus: null,
      goal: "Land 6 of every 10 balls inside your target window",
      blocks: [
        block("warmup", "Warm-up", warm, "Clean contact on your last 5", [P.rangeDrill("warmup")]),
        block(
          "routine",
          "One target, full routine",
          routine,
          "Land 6 of every 10 inside your target window",
          [P.rangeDrill("target_window")],
        ),
        block("random", "New target every ball", random, "Land 5 of every 10 inside the window", [P.MIXED()]),
        gameBlock(game),
      ],
    });
  }

  const lad = P.ladder(focus.family, focus.metric, focus.side); // direction-specific drills where they differ
  const start = ladderRung || P.startRung(focus.urgency);
  const drillRung = Math.max(2, start); // rung 1 (Hold) uses no balls, so the ball drill is at least Slow
  const [warm, drillBalls, feel, random, game] = split(n - 1, [0.12, 0.28, 0.22, 0.2, 0.18]);
  const blocks = [block("warmup", "Warm-up", warm, "Clean contact on your last 5", [P.rangeDrill("warmup")])];
  if (start === 1) {
    const note = "No balls: rehearse the position first.";
    blocks.push(
      block("hold", "Get the position", 0, "Hold it 10 times; check a few with the camera", lad[1], 1, note),
    );
  }
  const filmIt = P.drill(
    "Film one swing",
    "Prop the phone where you filmed before: behind you, on the target line.",
    "Hit one normal swing and film it. The app scores your " +
      focus.label.toLowerCase() +
      " and adjusts the rest of the session.",
    "Just swing: don't think about the drill.",
    "",
    "",
    "1 ball",
    2,
    "checkin",
  );
  blocks.push(
    block(
      "drill",
      lad[drillRung][0].name,
      drillBalls,
      '8 of every 10 with the drill\'s "got it"',
      lad[drillRung],
      drillRung,
    ),
    block("feel", lad[3][0].name, feel, "7 of every 10 with the feel", lad[3], 3),
    block(
      "check",
      "Swing check",
      1,
      `${focus.label}: ${P.passTarget(focus.urgency)} or lower`,
      [filmIt],
      null,
      null,
      {
        pass: "new targets and holes",
        fail: "more feel work",
      },
    ),
    block("random", "New target every ball", random, "Keep the feel on 6 of every 10", [P.MIXED()], 4),
    gameBlock(game),
  );
  return withIds({
    bucket,
    total: n,
    focus,
    start_rung: start,
    drill_rung: drillRung,
    goal: `${focus.label} to ${P.passTarget(focus.urgency)} on the swing check`,
    blocks,
  });
}

/**
 * After the check swing. Passed: the plan continues to new targets and holes. Not yet: the rest of
 * the bucket goes back to the drill and the feel block, so the last balls aren't spent grooving the
 * old move. Changes plan in place.
 * @returns {{passed: boolean, urgency: number, start_urgency: number}}
 */
export function adapt(plan, checkUrgency) {
  const focus = plan.focus;
  const ok = P.passed(checkUrgency, focus.urgency);
  if (!ok) {
    const lad = P.ladder(focus.family, focus.metric, focus.side);
    const r = plan.drill_rung ?? 2;
    const ci = plan.blocks.findIndex((b) => b.kind === "check");
    const rest = plan.blocks.slice(ci + 1);
    const balls = [...rest.map((b) => b.balls), 0, 0]; // keep every ball: same bucket, new blocks
    const name = lad[r][0].name;
    plan.blocks.splice(
      ci + 1,
      rest.length,
      block(
        "drill",
        `More ${name[0].toLowerCase() + name.slice(1)}`,
        balls[0],
        '8 of every 10 with the drill\'s "got it"',
        lad[r],
        r,
      ),
      block(
        "feel",
        lad[3][0].name,
        balls.slice(1).reduce((a, x) => a + x, 0),
        "7 of every 10 with the feel",
        lad[3],
        3,
      ),
    );
    withIds(plan);
  }
  return { passed: ok, urgency: checkUrgency, start_urgency: focus.urgency };
}

/** Put the drill a coach assigned first in the plan: in the block at its level, else in the ball drill. */
export function coachPick(plan, drill, rung) {
  const drills = plan.blocks.filter((b) => b.kind === "hold" || b.kind === "drill");
  const b = drills.find((x) => x.rung === rung) ?? drills.at(-1);
  b.steps = [drill, ...b.steps.filter((d) => d.id !== drill.id)];
  b.note = "Your coach picked this drill.";
  if (b.kind === "drill") b.title = drill.name;
}

/** Where this fault's ladder starts next time: one level up after a pass. */
export function nextRung(plan, check) {
  const start = plan.start_rung || 2;
  return check?.passed ? Math.min(4, start + 1) : start;
}

/** Display name of a metric. */
export const label = (key) => METRICS[key][0];
