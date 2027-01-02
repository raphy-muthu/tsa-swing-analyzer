// Did the fix last? The retest that opens a range session, and each fault's trend over time.
// JavaScript port of swing/progress.py; progress.test.js compares it with Python's output.
//
// "Rows" are the practiced range sessions, oldest first:
//   {session, focus: {metric, label, family, urgency} or null, start_rung, club, drills: [names],
//    check: {urgency, value, passed} or null, retest: retest() or null}
import { SETUP_FAMILIES } from "./range.js";

const HELD_DROP = 2; // this much better than when the work started counts as holding

/** Sort order that puts range2 before range10 (progress.natural). */
export function naturalCompare(a, b) {
  const parts = (s) => s.split(/(\d+)/).map((t) => (/^\d+$/.test(t) ? Number(t) : t.toLowerCase()));
  const x = parts(a),
    y = parts(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    if (typeof x[i] === typeof y[i]) return x[i] < y[i] ? -1 : 1;
    return typeof x[i] === "number" ? -1 : 1;
  }
  return x.length - y.length;
}

/** Whole days from session name `a` to session name `b` (both start with a date). */
export function daysBetween(a, b) {
  const day = (s) => Date.parse(`${s.slice(0, 10)}T00:00:00Z`);
  return Math.round((day(b) - day(a)) / 86400000);
}

/** The score of the last row's fault when it first became the focus, going back while it stayed the focus. */
function firstUrgency(rows) {
  const { metric } = rows.at(-1).focus;
  let start = rows.at(-1).focus.urgency;
  for (const r of [...rows].reverse()) {
    if (r.focus?.metric !== metric) break;
    start = r.focus.urgency;
  }
  return start;
}

/** What the next range session will retest: the fault of the last practiced session, or null. */
export function due(rows) {
  const r = rows.at(-1);
  if (!r?.focus) return null;
  return {
    metric: r.focus.metric,
    label: r.focus.label,
    family: r.focus.family,
    from: r.session,
    start: firstUrgency(rows),
    last: r.check ? r.check.urgency : r.focus.urgency,
    passed_before: !!r.check?.passed,
    club: r.club || "driver",
  };
}

/**
 * The retest result: due() plus the score `now`, whether the fix `held`, the `streak` of retests in a row it
 * held, the `days` since, and the ladder `rung` to go on with. Null when there is nothing to compare: no
 * earlier fault, or a setup fault filmed with another club (posture changes with the club).
 */
export function retest(rows, urgency, session, club = null) {
  const d = due(rows);
  if (!d) return null;
  const r = rows.at(-1);
  if (SETUP_FAMILIES.includes(d.family) && (club || "driver") !== (r.club || "driver")) return null;
  const held = urgency <= 3 || d.start - urgency >= HELD_DROP;
  const before = r.retest?.metric === d.metric ? (r.retest.streak ?? 0) : 0;
  const rung = r.start_rung || 2;
  return {
    ...d,
    now: urgency,
    held,
    streak: held ? before + 1 : 0,
    days: daysBetween(r.session, session),
    rung: held ? Math.min(4, rung + 1) : rung,
  };
}

/** What happened, in words. It says "while", because a drop is not proof that the drill caused it. */
function line(first, now, best, drills) {
  if (now >= first && best <= first - 2) return `Got to ${best}, now back at ${now}.`;
  if (now > first) return `Up from ${first} to ${now}.`;
  if (now === first) return `Still at ${now}.`;
  return `Dropped ${first} → ${now}` + (drills.length ? ` while you practiced ${drills.at(-1)}.` : ".");
}

/**
 * One entry per fault the golfer has worked on, the latest first: every score since the work started.
 * @param {{session: string, urgency: Record<string, number>}[]} swings one per analyzed session, oldest first
 */
export function trends(swings, rows) {
  const order = [
    ...new Set(
      [...rows]
        .reverse()
        .filter((r) => r.focus)
        .map((r) => r.focus.metric),
    ),
  ];
  const filmed = new Set(swings.map((s) => s.session));
  return order.map((metric) => {
    const mine = rows.filter((r) => r.focus?.metric === metric);
    const begin = mine[0].session;
    const points = swings
      .filter((s) => metric in s.urgency && naturalCompare(s.session, begin) >= 0)
      .map((s) => ({ session: s.session, kind: "swing", urgency: s.urgency[metric] }));
    if (!filmed.has(begin))
      // built from earlier swings: start with the score it was built on
      points.push({ session: begin, kind: "swing", urgency: mine[0].focus.urgency });
    for (const r of mine)
      if (r.check) points.push({ session: r.session, kind: "check", urgency: r.check.urgency });
    points.sort(
      (a, b) => naturalCompare(a.session, b.session) || (a.kind === "check") - (b.kind === "check"),
    );
    const drills = [...new Set(mine.flatMap((r) => r.drills))];
    const tests = rows.filter((r) => r.retest?.metric === metric);
    const [first, now] = [points[0].urgency, points.at(-1).urgency];
    return {
      metric,
      label: mine.at(-1).focus.label,
      family: mine.at(-1).focus.family,
      points,
      first,
      now,
      drills,
      streak: tests.length ? tests.at(-1).retest.streak : 0,
      line: line(first, now, Math.min(...points.map((p) => p.urgency)), drills),
    };
  });
}
