// The browser engine's "server": answers the same requests as the Python server (routes/*.py),
// but runs in the page and keeps its data in a Store (local/store.js). With it, the website works
// with no Mac running. api.js sends each call here or to the Python server.
//
// Each method matches one route and returns the same JSON shape. Video analysis comes in as the
// `analyze` function (local/video.js in the browser, a stand-in in tests), so this file has no
// browser-only code and node --test can run it.
//
// Only in the Mac version: finding the club shaft (swing/club.py, club3d.py), so no swing-plane scores and no
// club in 3D, and the 3D swings of single pros. docs/decisions.md says why.
import { validAssignment } from "../coachlink.js";
import { ofSession, ofSwing } from "../engine/confidence.js";
import { SWAP } from "../engine/data.js";
import * as P from "../engine/practice.js";
import { due, naturalCompare, retest, trends } from "../engine/progress.js";
import {
  adapt,
  ballsIn,
  BUCKETS,
  build,
  chooseFocus,
  clubNote,
  CLUBS,
  coachPick,
  focusFor,
  summarize,
} from "../engine/range.js";
import { match, shifted } from "../engine/style.js";
import { METRICS, roundScore, score, urgencyRaw } from "../engine/scoring.js";
import { oneAtATime } from "./queue.js";

export { naturalCompare };

/** Must match API_VERSION in routes/common.py and web/src/App.jsx. */
export const API_VERSION = 22;
const NO_3D = "This swing was read before the browser had 3D. Add it again to see it in 3D.";
const MAX_CLIPS = 3; // as in routes/uploads.py
const KEEP_VIDEOS = 6; // slow-motion clips are big, so the browser only keeps the newest ones

/** An error with an HTTP-style status; api.js shows its message like the server's "detail". */
export class HttpError extends Error {
  constructor(status, message) {
    super(message || `Request failed (${status})`);
    this.status = status;
  }
}

// ---------------------------------------------------------------- small helpers
/** numpy.median: the middle value, or the mean of the two middle values. */
export function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const pad = (n) => String(n).padStart(2, "0");
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localMinute = (d) => `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const clipBase = (name) =>
  (name || "clip")
    .replace(/\.[^.]+$/, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .slice(0, 60) || "clip";

/** The swing closest to the session median, in pro band widths (analyze.representative). */
function representative(results, med, ranges) {
  const dist = (r) =>
    Object.keys(med)
      .filter((k) => k in r.metrics)
      .reduce(
        (a, k) => a + Math.abs(r.metrics[k] - med[k]) / Math.max(ranges[k].p85 - ranges[k].p15, 1e-9),
        0,
      );
  return results.reduce((best, r) => (dist(r) < dist(best) ? r : best));
}

/** Median of each measurement over the swings that have it (club metrics can be missing). */
function medianMetrics(docs) {
  const keys = [...new Set(docs.flatMap((r) => Object.keys(r.metrics)))].sort();
  return Object.fromEntries(
    keys.map((k) => [k, median(docs.filter((r) => k in r.metrics).map((r) => r.metrics[k]))]),
  );
}

/** The pro data that is only needed for some screens, loaded when it is first asked for. */
const PRO_DATA = {
  styles: async () => (await import("../engine/pro-styles.json", { with: { type: "json" } })).default,
  body: async () => (await import("../engine/pro-3d.json", { with: { type: "json" } })).default,
};

/**
 * @param {object} opts
 * @param {import("./store.js").Store} opts.store
 * @param {(file: Blob & {name?: string}, o: {fast: boolean}) => Promise<object>} [opts.analyze]
 *   reads one video: the fields of analyzePose() plus images {phase: Blob}, keypoints, crops,
 *   lines (the body in every frame, for the replay) and body3d (engine/world.js)
 * @param {{styles: () => Promise<object>, body: () => Promise<object>}} [opts.pros] pro-styles and pro-3d.json
 * @param {object} [opts.ranges] the pro ranges (data/ranges.json)
 * @param {() => Date} [opts.clock] the time now (tests pass a fixed clock)
 */
export function createLocalServer({
  store,
  analyze = null,
  ranges = P.RANGES,
  pros = PRO_DATA,
  clock = () => new Date(),
}) {
  const jobs = new Map(); // session -> {running, failed, error, done, total, promise}
  const checkJobs = new Map(); // session -> {running, failed, error, promise}
  const reserved = new Set(); // names given out, so two starts at the same moment can't share one
  const readOne = analyze && oneAtATime(analyze);
  const addHistory = oneAtATime(async (row) => {
    const hist = [...(await allHistory()).filter((h) => h.session !== row.session), row];
    hist.sort((a, b) => naturalCompare(a.session, b.session));
    await store.put("kv", "history", hist);
  });
  const now = () => localMinute(clock());

  const kv = async (key, fallback) => (await store.get("kv", key)) ?? fallback;
  const loadState = () => kv("practice", {});
  const saveState = (st) => store.put("kv", "practice", st);
  const allHistory = () => kv("history", []);
  /** The golfer's sessions. Demo swings count only until they add one of their own (common.load_history). */
  async function history() {
    const hist = await allHistory();
    const own = hist.filter((h) => !h.demo);
    return own.length ? own : hist;
  }

  /** Tour ranges, moved toward the pros who swing like this golfer (common.ranges_for). */
  const rangesFor = (doc) => shifted(ranges, doc?.match);

  /** The pros who swing like this 3D body. The match is extra: never lose the analysis over it. */
  async function matchPros(body3d) {
    try {
      return body3d ? match(body3d, await pros.styles()) : null;
    } catch {
      return null;
    }
  }

  /** Re-score a saved session or swing with the current rules, and add the short coach copy. */
  function rescore(doc) {
    if (!doc || !doc.score) return doc;
    const sc = score(Object.fromEntries(doc.score.metrics.map((m) => [m.key, m.value])), rangesFor(doc));
    for (const m of sc.metrics) {
      const side = m.urgency > 3 ? P.sideOf(m) : 0;
      Object.assign(m, { side, ...P.coach(m.key, side) });
    }
    doc.score = sc;
    doc.headline = sc.fix_first ? P.headline(sc.fix_first) : null;
    return doc;
  }

  /** The 3D body of a session's most typical swing, if it was saved. */
  const sessionBody = (name, doc) =>
    doc.representative ? store.get("bodies", `${name}/${doc.representative}`) : undefined;

  /** The high / medium / low label for a session, from its saved swings (common.session_confidence). */
  async function sessionConfidence(name, doc) {
    const swings = {};
    for (const w of (doc.swings || []).filter((x) => !x.error))
      swings[w.clip] = await store.get("results", `${name}/${w.clip}`);
    const found = Object.values(swings).filter(Boolean);
    return found.length ? ofSession(swings[doc.representative] || found[0], found) : null;
  }

  async function latestSession() {
    const hist = await history();
    if (!hist.length) return null;
    return addChecks(rescore(await store.get("sessions", hist[hist.length - 1].session)));
  }

  /** Is this session one of the demo swings, or practice built on one? (common.is_demo) */
  const demoNames = async () => new Set((await allHistory()).filter((h) => h.demo).map((h) => h.session));

  /** The golfer's practiced range sessions, oldest first, for engine/progress.js (common.range_rows). */
  async function rangeRows(before = null) {
    const out = [];
    for (const n of (await store.keys("ranges")).sort(naturalCompare)) {
      if (before && naturalCompare(n, before) >= 0) break;
      const st = await store.get("ranges", n);
      if (!st?.plan || st.demo || !st.progress.some((p) => p.done)) continue;
      const { plan, check } = st;
      out.push({
        session: n,
        focus: plan.focus ?? null,
        start_rung: plan.start_rung ?? null,
        club: st.club ?? null,
        drills: plan.blocks
          .filter((b, i) => st.progress[i]?.done && ["hold", "drill", "feel"].includes(b.kind) && b.steps[0])
          .map((b) => b.steps[0].name),
        check: check ? { urgency: check.urgency, value: check.value, passed: check.passed } : null,
        retest: st.retest ?? null,
      });
    }
    return out;
  }

  /** Put the swing checks filmed since this session into its scores (common.add_checks). */
  async function addChecks(doc) {
    if (!doc) return doc;
    const done = (await rangeRows()).filter((r) => r.check && naturalCompare(r.session, doc.name) >= 0);
    if (!done.length) return doc;
    const values = Object.fromEntries(done.map((r) => [r.focus.metric, r.check.value]));
    for (const m of doc.score.metrics) m.value = values[m.key] ?? m.value;
    const { session, focus, check } = done.at(-1);
    doc.checked = {
      session,
      metric: focus.metric,
      label: focus.label,
      start: focus.urgency,
      now: check.urgency,
      passed: check.passed,
    };
    return rescore(doc);
  }

  /** How the last practiced fault did in this session's opening swings, or null (range.retest_of). */
  async function retestOf(name, sess, club) {
    const rows = await rangeRows(name);
    const m = sess.score.metrics.find((x) => x.key === due(rows)?.metric);
    return m ? retest(rows, m.urgency, name, club) : null;
  }

  function validClub(club) {
    if (!CLUBS.includes(club)) throw new HttpError(400, "Club must be driver, wood, iron or wedge");
    return club;
  }

  async function newSessionName() {
    const base = `${localDate(clock())}_range`;
    const taken = new Set([
      ...(await store.keys("sessions")),
      ...(await store.keys("ranges")),
      ...jobs.keys(),
    ]);
    // one past the highest number used today: filling a gap would make a new session sort as an old one
    const used = [...taken, ...reserved]
      .filter((n) => n.startsWith(base) && /^\d*$/.test(n.slice(base.length)))
      .map((n) => Number(n.slice(base.length)) || 1);
    const k = Math.max(0, ...used) + 1;
    const n = k === 1 ? base : `${base}${k}`;
    reserved.add(n);
    return n;
  }

  async function saveImages(session, prefix, images) {
    const names = {};
    for (const [ph, blob] of Object.entries(images || {})) {
      if (!blob) continue;
      const fn = `${prefix}_${ph}.jpg`;
      await store.put("images", `${session}/${fn}`, blob);
      names[ph] = fn;
    }
    return names;
  }

  /** Keep a swing's video, and the body lines drawn over it, for the replay. A full disk loses the replay, never the analysis. */
  async function saveVideo(session, clip, file, lines) {
    try {
      const old = [];
      for (const key of await store.keys("videos")) old.push([key, (await store.get("videos", key)).at]);
      old.sort((a, b) => b[1] - a[1]);
      for (const [key] of old.slice(KEEP_VIDEOS - 1)) await store.del("videos", key);
      const at = Math.max(clock().getTime(), (old[0]?.[1] ?? 0) + 1);
      await store.put("videos", `${session}/${clip}`, { blob: file, lines, at });
    } catch {
      /* out of space: the Analysis tab says there is no video */
    }
  }

  function validBucket(bucket) {
    try {
      ballsIn(bucket);
    } catch {
      throw new HttpError(400, "A bucket is small, medium, large or 10 to 200 balls");
    }
    return Object.hasOwn(BUCKETS, bucket) ? bucket : Number(bucket);
  }

  /** One video through the engine, with the "fast" fall-back rules of pipeline.analyze_clip. */
  async function readClip(file) {
    if (!analyze) throw new HttpError(501, "Video analysis isn't available here.");
    try {
      return await readOne(file, { fast: true });
    } catch (e) {
      return {
        error: /^(no golfer|the pose model)/.test(e?.message) ? e.message : "couldn't read this clip",
      };
    }
  }

  // ------------------------------------------------------------ analysis of filmed swings (analyze.py)
  async function analyzeSession(name, files, job, { club, demo = false }) {
    const results = [];
    const taken = new Set();
    for (const [i, file] of files.entries()) {
      const k = i + 1;
      const stem = clipBase(file.name || `swing${k}`);
      let base = stem;
      for (let n = 2; taken.has(base.toLowerCase()); n++) base = `${stem}_${n}`; // phones repeat names
      taken.add(base.toLowerCase());
      const raw = await readClip(file);
      const r = { ...raw, clip: file.name || base, swing_no: k, clip_base: base, club };
      delete r.images;
      delete r.lines;
      delete r.body3d;
      if (!r.error) {
        r.match = await matchPros(raw.body3d);
        r.score = score(r.metrics, rangesFor(r));
        r.images = await saveImages(name, base, raw.images);
        r.joints = Object.fromEntries(
          Object.entries(P.JOINT).map(([m, j]) => [m, r.lefty ? swapSide(j) : j]),
        );
        await store.put("results", `${name}/${base}`, r);
        if (raw.body3d) await store.put("bodies", `${name}/${base}`, { ...raw.body3d, id: base });
        await saveVideo(name, base, file, raw.lines);
      }
      results.push(r);
      job.done = k;
    }
    const ok = results.filter((r) => !r.error);
    if (!ok.length)
      throw new Error("no swings analyzed: " + [...new Set(results.map((r) => r.error))].sort().join("; "));
    const med = medianMetrics(ok);
    const rep = representative(ok, med, ranges);
    const sc = score(med, rangesFor(rep)); // the most typical swing decides who you swing like
    const hist = (await allHistory()).filter((h) => h.session !== name);
    const before = hist.filter((h) => naturalCompare(h.session, name) < 0 && !h.demo);
    await addHistory({
      session: name,
      analyzed: now(),
      swings: ok.length,
      club,
      overall: sc.overall,
      phases: sc.phases,
      urgency: Object.fromEntries(sc.metrics.map((m) => [m.key, m.urgency])),
      median: med,
      match: rep.match,
      ...(demo && { demo }),
    });
    await store.put("sessions", name, {
      name,
      analyzed: now(),
      swing_count: ok.length,
      club,
      score: sc,
      notes: [
        `Session median of ${ok.length} swings. Pictures from swing ${rep.swing_no}, the most typical one.`,
      ],
      match: rep.match,
      representative: rep.clip_base,
      images: rep.images,
      keypoints: rep.keypoints,
      crops: rep.crops,
      plane: rep.plane || {},
      joints: rep.joints,
      headline: sc.fix_first ? P.headline(sc.fix_first) : null,
      previous: before.length
        ? { session: before[before.length - 1].session, urgency: before[before.length - 1].urgency }
        : null,
      swings: results.map((r) => ({
        swing_no: r.swing_no,
        clip: r.clip_base,
        error: r.error ?? null,
        overall: r.score ? r.score.overall : null,
        phases: r.score ? r.score.phases : null,
        fix_first: r.score?.fix_first ? r.score.fix_first.label : null,
        headline: r.score?.fix_first ? P.headline(r.score.fix_first) : null,
        impact_source: r.impact_source ?? null,
      })),
      engine: "browser",
    });
  }

  /** Runs a background job and records how it went, so the app can poll it. */
  function startJob(map, name, total, work) {
    const job = { running: true, failed: false, error: null, done: 0, total };
    job.promise = Promise.resolve()
      .then(() => work(job))
      .then(
        () => (job.running = false),
        (e) => Object.assign(job, { running: false, failed: true, error: e?.message || String(e) }),
      );
    map.set(name, job);
    return job;
  }

  function status(name, hasSession) {
    const job = jobs.get(name);
    if (!job) {
      // The page was closed during the analysis: the work is gone, so say so instead of waiting forever.
      return hasSession
        ? { running: false, finished: true, failed: false, error: null, done: 0, total: 0 }
        : {
            running: false,
            finished: false,
            failed: true,
            error: "The analysis stopped when the page closed. Film your swings again.",
            done: 0,
            total: 0,
          };
    }
    return {
      running: job.running,
      finished: !job.running && !job.failed && hasSession,
      failed: job.failed,
      error: job.error,
      done: job.done,
      total: job.total,
    };
  }

  // ------------------------------------------------------------ range sessions (routes/range.py)
  async function rangeState(name) {
    const st = await store.get("ranges", name);
    if (st === undefined) throw new HttpError(404, "Range session not found");
    return st;
  }

  /** Build the plan once the swings are analyzed (focus from the median + each swing). */
  async function rangePlan(name) {
    const st = await rangeState(name);
    if (st.plan != null) return st;
    const sess = rescore(await store.get("sessions", name));
    if (!sess) return st;
    const swings = [];
    for (const w of sess.swings.filter((w) => !w.error))
      swings.push(rescore(await store.get("results", `${name}/${w.clip}`)));
    const { coach, demo } = st;
    const rt = demo || st.reused ? null : await retestOf(name, sess, st.club);
    let focus, reason, warning;
    if (coach) {
      // the golfer chose their coach's pick
      [focus, , warning] = focusFor(sess.score, P.FAMILY_OF[coach.metric], coach.metric);
      reason = "coach";
    } else if (rt && !rt.held) {
      // the last fix didn't last: work on it again
      [focus, , warning] = focusFor(sess.score, rt.family, rt.metric);
      reason = "retest";
    } else if (st.chosen) {
      [focus, reason, warning] = focusFor(sess.score, st.chosen.family, st.chosen.metric ?? null);
    } else {
      [focus, reason, warning] = chooseFocus(
        sess.score,
        swings.filter(Boolean).map((w) => w.score),
      );
    }
    const pst = await loadState();
    const ladders = (pst.range_ladders ||= {});
    if (rt) ladders[rt.family] = rt.rung;
    const rung = coach ? coach.rung : focus && !demo ? ladders[focus.family] : null;
    const plan = build(focus, st.bucket, rung ?? null);
    if (coach) {
      coachPick(plan, P.drillById(coach.drill), coach.rung);
      if (JSON.stringify(pst.coach) === JSON.stringify(coach)) delete pst.coach; // used now
    }
    if (rt || coach) await saveState(pst);
    if (focus) {
      const fm = sess.score.metrics.find((m) => m.key === focus.metric);
      const fam = P.FAMILIES[focus.family];
      Object.assign(plan.focus, {
        headline: fm ? P.headline(fm) : null,
        hint: P.directionHint(focus.metric, focus.side),
        why: fam.why,
        family_label: fam.label,
        tpi: fam.tpi,
        warning: [warning, clubNote(focus, st.club)].filter(Boolean).join(" ") || null,
        cost: P.cost(focus.metric, focus.side),
        pro_line: P.proLine(focus.metric),
        short: focus.label,
        ...shortCopy(focus),
        hold: P.ladder(focus.family, focus.metric, focus.side)[1][0], // the step-back drill
      });
    }
    plan.reason = reason;
    Object.assign(st, {
      plan,
      retest: rt,
      progress: plan.blocks.map(() => ({ hits: 0, misses: 0, done: false })),
      swing_count: swings.length,
      overall: sess.score.overall,
    });
    await store.put("ranges", name, st);
    return st;
  }

  function shortCopy(f) {
    const c = P.coach(f.metric, f.side);
    return { coach: c.short, goal_short: c.goal, causes: c.causes, check_lines: P.checkLines(f.metric) };
  }

  /** Copy analyzed swings into a new range session and score their median (range.reuse_swings). */
  async function reuseSwings(picks, bucket, extra = {}) {
    const docs = [];
    for (const pk of picks) {
      const r = await store.get("results", `${pk.session}/${pk.clip}`);
      if (!r) throw new HttpError(404, `Swing not found: ${pk.session} / ${pk.clip}`);
      docs.push([pk, r]);
    }
    const [first, r1] = docs[0];
    const club = r1.club || (await store.get("ranges", first.session))?.club || "driver";
    const demos = await demoNames();
    const demo = picks.some((pk) => demos.has(pk.session)); // practice on a demo swing isn't the golfer's own
    const name = await newSessionName();
    const swings = [];
    const copies = [];
    for (const [i, [pk, r0]] of docs.entries()) {
      const clip = `${pk.session}__${pk.clip}`;
      const r = { ...r0, swing_no: i + 1, clip_base: clip, reused_from: pk, images: {} };
      for (const [ph, fn] of Object.entries(r0.images || {})) {
        const blob = await store.get("images", `${pk.session}/${fn}`);
        if (blob) {
          r.images[ph] = `${clip}_${ph}.jpg`;
          await store.put("images", `${name}/${r.images[ph]}`, blob);
        }
      }
      await store.put("results", `${name}/${clip}`, r);
      swings.push({ swing_no: i + 1, clip, overall: r.score.overall });
      copies.push(r);
    }
    const rep = copies[0]; // the first picked swing says who you swing like
    const sc = score(medianMetrics(docs.map(([, r]) => r)), rangesFor(rep));
    await store.put("sessions", name, {
      name,
      analyzed: now(),
      swing_count: docs.length,
      club,
      score: sc,
      swings,
      images: rep.images,
      keypoints: rep.keypoints,
      joints: rep.joints,
      crops: rep.crops,
      plane: rep.plane,
      reused: true,
      match: rep.match ?? null,
    });
    await store.put("ranges", name, {
      bucket,
      club,
      created: now(),
      plan: null,
      reused: picks,
      ...(demo && { demo }),
      ...extra,
    });
    return { name };
  }

  /** The check swing's result, applied to the plan the first time it is read. */
  async function applyCheck(name, st) {
    const res = st.check_result;
    const nBefore = st.plan.blocks.length;
    st.check = { ...adapt(st.plan, res.urgency), value: res.value, at: now(), visual: res.visual ?? null };
    const nb = st.plan.blocks.length; // "Not yet" can change the number of blocks
    if (nb !== nBefore) {
      const kept = st.progress.slice(0, nb);
      st.progress = [
        ...kept,
        ...Array.from({ length: nb - kept.length }, () => ({ hits: 0, misses: 0, done: false })),
      ];
    }
    st.check_applied = true;
    await store.put("ranges", name, st);
  }

  async function practiceFamilies() {
    const latest = await latestSession();
    const by = Object.fromEntries((latest?.score.metrics || []).map((m) => [m.key, m]));
    const rungsJson = (lad) =>
      Object.keys(lad)
        .map(Number)
        .sort((a, b) => a - b)
        .map((r) => ({ rung: r, name: P.RUNGS[r], drills: lad[r].map(P.withMedia) }));
    const families = Object.entries(P.FAMILIES).map(([key, f]) => {
      const ms = f.metrics.map((mk) => {
        const m = by[mk];
        const side = m && m.urgency > 3 ? P.sideOf(m) : 0;
        return {
          key: mk,
          label: METRICS[mk][0],
          urgency: m ? m.urgency : null,
          side,
          ...P.coach(mk, side),
          rank_urgency: m ? (m.rank_urgency ?? null) : null,
          issue: m ? m.issue : null,
          hint: side ? P.directionHint(mk, side) : null,
          style_note: m ? (m.style_note ?? null) : null,
          rungs: P.hasVariant(mk, side) ? rungsJson(P.ladder(key, mk, side)) : null,
        };
      });
      const worst = Math.max(0, ...ms.map((x) => x.rank_urgency || 0));
      const top =
        worst > 3 ? ms.reduce((a, x) => ((x.rank_urgency || 0) > (a.rank_urgency || 0) ? x : a)) : null;
      const others = new Map(); // directions that share the same drills show once
      for (const [mk, side, v] of P.variants()) {
        if (!f.metrics.includes(mk) || (top && top.key === mk && top.side === side)) continue;
        const sig = JSON.stringify(Object.entries(v).map(([r, ds]) => [r, ds.map((d) => d.id)]));
        if (!others.has(sig)) others.set(sig, { for: [], rungs: rungsJson(v) });
        others.get(sig).for.push({ metric: mk, side, title: P.headlineFor(mk, side) ?? METRICS[mk][0] });
      }
      return {
        key,
        label: f.label,
        tpi: f.tpi,
        why: f.why,
        metrics: ms,
        worst: worst || null,
        start_rung: worst > 3 ? P.startRung(worst) : null,
        rungs: rungsJson(top ? P.ladder(key, top.key, top.side) : P.familyLadder(key)),
        others: [...others.values()],
      };
    });
    return { families, session: latest ? latest.name : null };
  }

  return {
    store,
    /** Waits for every running job (tests and the "Reading your swings" screen use this). */
    idle: () => Promise.all([...jobs.values(), ...checkJobs.values()].map((j) => j.promise)),

    // ---------------------------------------------------------- Progress, history, sessions
    async overview() {
      const hist = await history();
      for (const h of hist) {
        if (!h.median) continue;
        const sc = score(h.median, rangesFor(h));
        Object.assign(h, {
          overall: sc.overall,
          phases: sc.phases,
          urgency: Object.fromEntries(sc.metrics.map((m) => [m.key, m.urgency])),
        });
      }
      const latest = await latestSession();
      if (latest) {
        latest.has_3d = !!(await sessionBody(latest.name, latest));
        latest.confidence = await sessionConfidence(latest.name, latest);
      }
      const running = [...jobs.entries()].filter(([, j]) => j.running).map(([n]) => n);
      const rangeNames = new Set(await store.keys("ranges"));
      return {
        api_version: API_VERSION,
        history: hist,
        metrics: Object.entries(METRICS).map(([key, v]) => ({ key, label: v[0], phase: v[1], unit: v[2] })),
        running: running.filter((n) => rangeNames.has(n)),
        adding: running.filter((n) => !rangeNames.has(n)),
        latest,
      };
    },

    async history() {
      const rows = await history();
      const own = rows.some((h) => !h.demo);
      const hist = Object.fromEntries(rows.map((h) => [h.session, h]));
      const rangeNames = new Set(await store.keys("ranges"));
      const names = new Set([...(await store.keys("sessions")), ...rangeNames]);
      const out = [];
      for (const n of names) {
        if (rangeNames.has(n)) {
          const rg = await store.get("ranges", n);
          if (!rg.plan || (own && rg.demo)) continue; // practice on a demo swing leaves with the demo
          const chk = rg.check;
          out.push({
            session: n,
            kind: "range",
            date: n.slice(0, 10),
            overall: rg.overall ?? null,
            swings: rg.swing_count ?? null,
            demo: !!rg.demo,
            finished: !!rg.finished,
            check: chk ? { start: chk.start_urgency, now: chk.urgency, passed: chk.passed } : null,
          });
        } else if (hist[n]) {
          const s = (await store.get("sessions", n)) || {};
          const sc = hist[n].median ? score(hist[n].median, rangesFor(hist[n])) : null;
          const count = s.swing_count || hist[n].swings;
          out.push({
            session: n,
            kind: (count || 1) > 3 ? "full" : "analysis",
            date: n.slice(0, 10),
            overall: sc ? sc.overall : hist[n].overall,
            swings: count,
            demo: !!hist[n].demo,
          });
        }
      }
      out.sort((a, b) => naturalCompare(b.session, a.session));
      return { sessions: out };
    },

    async session(name) {
      const s = rescore(await store.get("sessions", name));
      if (!s) throw new HttpError(404, "Session not analyzed yet");
      return {
        ...s,
        ranges: rangesFor(s),
        has_3d: !!(await sessionBody(name, s)),
        confidence: await sessionConfidence(name, s),
      };
    },

    async swing(name, clip) {
      const r = rescore(await store.get("results", `${name}/${clip}`));
      if (!r) throw new HttpError(404, "Swing not found");
      const has_video = !!(await store.get("videos", `${name}/${clip}`));
      const has_3d = !!(await store.get("bodies", `${name}/${clip}`));
      return { ...r, ranges: rangesFor(r), has_video, has_3d, confidence: ofSwing(r) };
    },

    videoBlob: async (name, clip) => {
      const v = await store.get("videos", `${name}/${clip}`);
      if (!v) throw new HttpError(404, "No video saved for this swing");
      return v.blob;
    },

    lines: async (name, clip) => {
      const v = await store.get("videos", `${name}/${clip}`);
      if (!v?.lines) throw new HttpError(404, "No body lines saved for this swing");
      return v.lines;
    },

    async swings() {
      const demos = await demoNames();
      const out = [];
      for (const key of await store.keys("results")) {
        const r = rescore(await store.get("results", key));
        if (!r?.score || r.reused_from) continue; // don't list copies made by earlier reuse
        const i = key.indexOf("/");
        const ff = r.score.fix_first;
        out.push({
          session: key.slice(0, i),
          clip: key.slice(i + 1),
          swing_no: r.swing_no ?? null,
          overall: r.score.overall,
          fix_first: ff ? ff.label : null,
          image: (r.images || {}).setup ?? null,
          reused: false,
          demo: demos.has(key.slice(0, i)),
        });
      }
      out.sort((a, b) => naturalCompare(b.session, a.session) || naturalCompare(b.clip, a.clip));
      return { swings: out };
    },

    imageBlob: (name, file) => store.get("images", `${name}/${file}`),
    imageKeys: async (name) =>
      (await store.keys("images"))
        .filter((k) => k.startsWith(name + "/"))
        .map((k) => k.slice(name.length + 1)),
    ranges: async () => ranges,
    proPose: async () => P.PRO_POSE,
    proPhotos: async () => {
      throw new HttpError(404, "Photos of real pros are only in the Mac version");
    },
    pro3d: async (id) => {
      if (id) throw new HttpError(404, "The 3D swings of single pros are only in the Mac version");
      return pros.body();
    },
    swing3d: async (name, clip) => {
      const doc = await store.get("bodies", `${name}/${clip}`);
      if (!doc) throw new HttpError(404, NO_3D);
      return doc;
    },

    // ---------------------------------------------------------- range sessions
    async rangeCurrent() {
      const names = (await store.keys("ranges")).filter((n) => n.includes("_range")).sort(naturalCompare);
      const last = names[names.length - 1];
      return { current: last ?? null, finished: !!last && !!(await store.get("ranges", last)).finished };
    },

    /** POST /api/range: start a range session from 1-2 filmed swings (analysis runs in the background). */
    async rangeCreate(files, bucket = "medium", club = "driver", useCoach = false) {
      bucket = validBucket(bucket);
      validClub(club);
      const clips = [...files].slice(0, 2);
      if (!clips.length) throw new HttpError(400, "Film 1 or 2 swings");
      const name = await newSessionName();
      const coach = useCoach && (await loadState()).coach;
      await store.put("ranges", name, { bucket, club, created: now(), plan: null, ...(coach && { coach }) });
      startJob(jobs, name, clips.length, (job) => analyzeSession(name, clips, job, { club }));
      return { name };
    },

    /** Analyze 1-3 swings without a range session. club: what they were hit with. demo: one of the app's
     * demo swings, not the golfer's. */
    async addSwings(files, { club = "driver", demo = false } = {}) {
      validClub(club);
      const clips = [...files];
      if (!clips.length) throw new HttpError(400, "Choose a video first");
      if (clips.length > MAX_CLIPS) throw new HttpError(400, `Add up to ${MAX_CLIPS} videos at a time`);
      const name = await newSessionName();
      startJob(jobs, name, clips.length, (job) => analyzeSession(name, clips, job, { club, demo }));
      return { name };
    },

    async addStatus(name) {
      const s = await store.get("sessions", name);
      const bad = (s?.swings || []).filter((w) => w.error);
      const why = [...new Set(bad.map((w) => w.error))].sort().join("; ") || null;
      return { ...status(name, !!s), skipped: bad.length, why };
    },

    async rangeFromSwings(item) {
      const picks = (item?.swings || []).slice(0, 2);
      const bucket = validBucket(item?.bucket ?? "medium");
      if (!picks.length) throw new HttpError(400, "Pick 1 or 2 swings");
      const coach = item.coach && (await loadState()).coach;
      return reuseSwings(picks, bucket, coach ? { coach } : {});
    },

    async rangePractice(item) {
      const family = item?.family;
      if (!Object.hasOwn(P.FAMILIES, family || "")) throw new HttpError(400, "Unknown fault");
      const bucket = validBucket(item.bucket ?? "medium");
      const latest = await latestSession();
      if (!latest)
        throw new HttpError(400, "Analyze a swing first, so the app has something to measure against.");
      const picks = latest.swings
        .filter((w) => !w.error)
        .map((w) => ({ session: latest.name, clip: w.clip }));
      if (!picks.length) throw new HttpError(400, "Your latest session has no usable swings.");
      return reuseSwings(picks, bucket, { chosen: { family, metric: item.metric ?? null } });
    },

    async range(name) {
      let st = await rangePlan(name);
      if (st.plan == null) {
        return { name, analyzing: true, ...status(name, !!(await store.get("sessions", name))) };
      }
      st = structuredClone(st);
      for (const b of st.plan.blocks) {
        b.steps = b.steps.map((d) => (d.id ? P.withMedia(d) : d));
        if (b.kind === "check") b.title = "Swing check";
      }
      if (st.plan.focus?.hold) st.plan.focus.hold = P.withMedia(st.plan.focus.hold);
      delete st.check_result;
      delete st.check_applied;
      return {
        name,
        analyzing: false,
        ...st,
        summary: summarize(st.plan, st.progress, st.check ?? null),
        seen_drills: (await loadState()).seen_drills || [],
      };
    },

    async rangeProgress(name, item) {
      const st = await rangePlan(name);
      const i = Number.parseInt(item?.block ?? -1, 10);
      if (!st.plan || !(i >= 0 && i < st.progress.length)) throw new HttpError(400, "Unknown block");
      if (item.start && !st.started) st.started = now(); // first block opened: the real start time
      for (const k of ["hits", "misses"])
        if (k in item) st.progress[i][k] = Math.max(0, Math.trunc(Number(item[k])));
      if ("done" in item) st.progress[i].done = !!item.done;
      if ("feel" in item) {
        let f = item.feel;
        if (typeof f === "number" && f >= 1 && f <= 10) f = Math.round(f);
        else if (![null, "Rarely", "About half", "Mostly"].includes(f))
          throw new HttpError(400, "feel must be 1 to 10");
        st.progress[i].feel = f;
      }
      await store.put("ranges", name, st);
      const { check_result: _r, check_applied: _a, ...out } = st;
      return { ...out, summary: summarize(st.plan, st.progress, st.check ?? null) };
    },

    /** POST /api/range/{name}/check: score the focus measurement on one check swing (checkin.py). */
    async rangeCheck(name, file) {
      const st = await rangePlan(name);
      const focus = st.plan?.focus;
      if (!focus) throw new HttpError(400, "This session has no focus to check");
      st.check_result = null;
      st.check_applied = false;
      await store.put("ranges", name, st);
      startJob(checkJobs, name, 1, async () => {
        const r = await readClip(file);
        if (r.error) throw new Error(r.error);
        if (!(focus.metric in r.metrics)) throw new Error("couldn't see the club clearly");
        const value = r.metrics[focus.metric];
        const mine = rangesFor(await store.get("sessions", name)); // judged like the session that set the focus
        const visual = {
          images: await saveImages(name, "check", r.images),
          keypoints: r.keypoints || {},
          crops: r.crops || {},
        };
        const fresh = await rangeState(name);
        fresh.check_result = {
          metric: focus.metric,
          value: Math.round(value * 1000) / 1000,
          urgency: roundScore(urgencyRaw(value, mine[focus.metric])[0]),
          clips: [{ clip: file.name || "check", value, impact_source: r.impact_source }],
          visual,
        };
        fresh.check_applied = false;
        await store.put("ranges", name, fresh);
      });
      return { started: true };
    },

    async rangeCheckStatus(name) {
      const st = await rangePlan(name);
      const job = checkJobs.get(name);
      if (!st.check_result) {
        return {
          running: !!job?.running,
          failed: !!job?.failed || (!job && st.check_applied === false),
          error: job?.error ?? null,
        };
      }
      if (!st.check_applied) await applyCheck(name, st);
      const metric = st.check_result.metric;
      return {
        running: false,
        finished: true,
        check: st.check,
        plan: st.plan,
        ranges: rangesFor(await store.get("sessions", name))[metric],
        label: METRICS[metric][0],
      };
    },

    async rangeFinish(name) {
      const st = await rangePlan(name);
      const plan = st.plan || {};
      const focus = plan.focus;
      if (focus && !st.finished && !st.demo) {
        const pst = await loadState();
        const lad = (pst.range_ladders ||= {});
        const start = plan.start_rung ?? P.startRung(focus.urgency);
        lad[focus.family] = st.check?.passed ? Math.min(4, start + 1) : start;
        await saveState(pst);
      }
      st.finished = now();
      await store.put("ranges", name, st);
      const { check_result: _r, check_applied: _a, ...out } = st;
      return { ...out, summary: summarize(plan, st.progress || [], st.check ?? null) };
    },

    // ---------------------------------------------------------- progress and coach (routes/progress.py)
    /** Each fault's trend, what the next session retests, and an assignment that is waiting. */
    async progress() {
      const rows = await rangeRows();
      const swings = (await allHistory())
        .filter((h) => h.median && !h.demo)
        .map((h) => ({
          session: h.session,
          urgency: Object.fromEntries(score(h.median, rangesFor(h)).metrics.map((m) => [m.key, m.urgency])),
        }));
      return { faults: trends(swings, rows), retest: due(rows), coach: (await loadState()).coach ?? null };
    },

    /** Save a coach's assignment for the next range session. An empty item removes it. */
    async setCoach(item) {
      const st = await loadState();
      if (Object.keys(item || {}).length) {
        const a = validAssignment(item); // anyone can write a link
        if (!a) throw new HttpError(400, "This coach link can't be used");
        st.coach = { ...a, received: now() };
      } else delete st.coach;
      await saveState(st);
      return { coach: st.coach ?? null };
    },

    // ---------------------------------------------------------- drill library (routes/drills.py)
    async drills() {
      const { families, session } = await practiceFamilies();
      return { families, session, has_3d: false, seen: (await loadState()).seen_drills || [] };
    },

    async drill(id) {
      const all = P.allDrills();
      if (!all[id]) throw new HttpError(404, "Unknown drill");
      const used = [];
      for (const fam of P.LADDER_FAMILIES) {
        for (const [r, ds] of Object.entries(P.familyLadder(fam))) {
          if (ds.some((x) => x.id === id))
            used.push({
              family: fam,
              family_label: P.FAMILIES[fam].label,
              rung: Number(r),
              level: P.RUNGS[r],
              direction: null,
            });
        }
      }
      for (const [mk, side, v] of P.variants()) {
        for (const [r, ds] of Object.entries(v)) {
          if (ds.some((x) => x.id === id))
            used.push({
              family: P.FAMILY_OF[mk],
              family_label: P.FAMILIES[P.FAMILY_OF[mk]].label,
              rung: Number(r),
              level: P.RUNGS[r],
              direction: P.headlineFor(mk, side),
            });
        }
      }
      return {
        ...P.withMedia(all[id]),
        used_in: used,
        seen: ((await loadState()).seen_drills || []).includes(id),
      };
    },

    async drillSeen(id) {
      if (!P.allDrills()[id]) throw new HttpError(404, "Unknown drill");
      const st = await loadState();
      const seen = (st.seen_drills ||= []);
      if (!seen.includes(id)) {
        seen.push(id);
        await saveState(st);
      }
      return { seen };
    },
  };
}

// A left-hander's swing is mirrored, so its joint numbers swap sides (analyze.py "joints").
const SWAP_OF = new Map(
  SWAP.flatMap(([a, b]) => [
    [a, b],
    [b, a],
  ]),
);
const swapSide = (j) => SWAP_OF.get(j) ?? j;
