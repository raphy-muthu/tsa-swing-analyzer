// Tests for the browser engine's server (local/server.js) with an in-memory store.
// The video reader is replaced by the saved real swing (engine fixture), so no camera or MediaPipe
// is needed. Run: cd web && npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { analyzePose } from "../engine/analyze.js";
import { RANGES } from "../engine/practice.js";
import { createLocalServer, HttpError, median, naturalCompare } from "./server.js";
import { memoryStore } from "./store.js";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const SW = load("../engine/__fixtures__/swing_img1384.json");
const DRILLS = load("../engine/__fixtures__/api_drills.json");
const pose = SW.px.map((f) => f.map((q) => (q[0] == null ? [NaN, NaN] : q)));

/** Stand-in for local/video.js: the real swing from the repo, with tiny fake photos. */
async function fakeAnalyze(file) {
  if (file.name === "broken.mov") throw new Error("decode failed");
  if (file.name === "empty.mov") return { error: "no golfer found in most frames" };
  const r = analyzePose({ px: pose, ts: SW.ts, W: SW.W, ranges: RANGES });
  const kp = Array.from({ length: 33 }, () => [0.5, 0.5]);
  return {
    ...r,
    fps: 60,
    lines: { size: [10, 10], ms: [0], points: [[]], plane: null },
    images: { setup: new Blob(["s"]), top: new Blob(["t"]), impact: new Blob(["i"]) },
    keypoints: { setup: kp, top: kp, impact: kp },
    crops: { setup: [0, 0, 10, 10], top: [0, 0, 10, 10], impact: [0, 0, 10, 10] },
  };
}

const clip = (name = "IMG_1384.mov") => Object.assign(new Blob(["video"]), { name });
const day = new Date(2026, 11, 27, 9, 30); // Dec 27, 2026, 09:30 local
let S;
beforeEach(() => {
  S = createLocalServer({ store: memoryStore(), analyze: fakeAnalyze, clock: () => day });
});

/** Films `files`, waits for the analysis, and returns the session name. */
async function film(files = [clip()], bucket = "small") {
  const { name } = await S.rangeCreate(files, bucket);
  await S.idle();
  return name;
}

test("helpers: natural sort and numpy-style median", () => {
  assert.deepEqual(["a_range10", "a_range2", "a_range"].sort(naturalCompare), [
    "a_range",
    "a_range2",
    "a_range10",
  ]);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test("a new browser has no sessions, no history and no range session", async () => {
  const ov = await S.overview();
  assert.deepEqual(ov.history, []);
  assert.equal(ov.latest, null);
  assert.equal(ov.metrics.length, 15);
  assert.deepEqual(await S.history(), { sessions: [] });
  assert.deepEqual(await S.rangeCurrent(), { current: null, finished: false });
});

test("filming swings: analyzing first, then a plan whose balls add up to the bucket", async () => {
  const { name } = await S.rangeCreate([clip()], "small");
  assert.equal(name, "2026-12-27_range");
  const early = await S.range(name);
  assert.equal(early.analyzing, true);
  await S.idle();
  const r = await S.range(name);
  assert.equal(r.analyzing, false);
  assert.equal(
    r.plan.blocks.reduce((a, b) => a + b.balls, 0),
    35,
  );
  assert.equal(r.progress.length, r.plan.blocks.length);
  assert.ok(r.plan.focus, "the real swing has a fault to work on");
  assert.equal(r.plan.focus.metric, SW.score.fix_first);
  assert.ok(r.plan.focus.coach && r.plan.focus.why && r.plan.focus.hold.name);
});

test("the analyzed session keeps its photos, scores and history row", async () => {
  const name = await film();
  await S.range(name); // opening the session builds its plan, like the app does
  const s = await S.session(name);
  assert.equal(s.swing_count, 1);
  assert.equal(s.score.overall, SW.score.overall);
  assert.deepEqual(Object.keys(s.images).sort(), ["impact", "setup", "top"]);
  assert.ok(await S.imageBlob(name, s.images.setup));
  assert.deepEqual((await S.imageKeys(name)).sort(), Object.values(s.images).sort());
  const ov = await S.overview();
  assert.equal(ov.latest.name, name);
  assert.equal(ov.history.length, 1);
  const h = await S.history();
  assert.equal(h.sessions[0].kind, "range");
  const sw = await S.swing(name, s.swings[0].clip);
  assert.equal(sw.score.overall, SW.score.overall);
  assert.equal((await S.swings()).swings.length, 1);
});

test("a second session the same day gets the next name", async () => {
  await film();
  assert.equal(await film(), "2026-12-27_range2");
});

test("an unreadable video fails with a message instead of waiting forever", async () => {
  const name = await film([clip("broken.mov")]);
  const r = await S.range(name);
  assert.equal(r.analyzing, true);
  assert.equal(r.failed, true);
  assert.match(r.error, /couldn't read this clip/);
});

test("one bad clip out of two is skipped and the other is used", async () => {
  const name = await film([clip("empty.mov"), clip()]);
  const s = await S.session(name);
  assert.equal(s.swing_count, 1);
  assert.equal(s.swings[0].error, "no golfer found in most frames");
});

test("logging progress, and refusing a block that doesn't exist", async () => {
  const name = await film();
  const r = await S.rangeProgress(name, { block: 0, start: true, done: true, hits: 4, misses: 1, feel: 7 });
  assert.equal(r.progress[0].done, true);
  assert.equal(r.started, "2026-12-27T09:30");
  assert.equal(r.summary.blocks[0].n, 5);
  await assert.rejects(
    S.rangeProgress(name, { block: 99 }),
    (e) => e instanceof HttpError && e.status === 400,
  );
  await assert.rejects(S.rangeProgress(name, { block: 0, feel: 50 }), /feel must be 1 to 10/);
});

test("the check swing is scored, applied to the plan once, and moves the ladder on finish", async () => {
  const name = await film();
  const before = (await S.range(name)).plan.blocks.length;
  assert.deepEqual(await S.rangeCheck(name, clip("check.mov")), { started: true });
  await S.idle();
  const c = await S.rangeCheckStatus(name);
  assert.equal(c.finished, true);
  assert.equal(c.check.passed, false, "the same swing again is not better");
  assert.ok(c.check.visual.images.impact);
  const again = await S.rangeCheckStatus(name);
  assert.equal(again.plan.blocks.length, c.plan.blocks.length, "applied only once");
  assert.ok(c.plan.blocks.length <= before + 1);
  const r = await S.range(name);
  assert.equal(r.progress.length, r.plan.blocks.length);
  assert.equal(r.check_result, undefined, "internal fields stay internal");
  const fin = await S.rangeFinish(name);
  assert.equal(fin.finished, "2026-12-27T09:30");
  assert.deepEqual(await S.rangeCurrent(), { current: name, finished: true });
  const next = await film();
  assert.equal((await S.range(next)).plan.start_rung, r.plan.start_rung, "not passed: same level next time");
});

test("reusing earlier swings builds a plan straight away, and 'Practice this' uses the chosen fault", async () => {
  const name = await film();
  const s = await S.session(name);
  const { name: reused } = await S.rangeFromSwings({
    swings: [{ session: name, clip: s.swings[0].clip }],
    bucket: 40,
  });
  const r = await S.range(reused);
  assert.equal(r.analyzing, false);
  assert.equal(r.plan.total, 40);
  assert.ok(await S.imageBlob(reused, (await S.session(reused)).images.setup), "photos are copied");
  assert.equal((await S.swings()).swings.length, 1, "copies are not listed as new swings");
  const { name: chosen } = await S.rangePractice({ family: "head", bucket: "small" });
  assert.equal((await S.range(chosen)).plan.focus.family, "head");
  await assert.rejects(S.rangePractice({ family: "nope" }), /Unknown fault/);
  await assert.rejects(S.rangeFromSwings({ swings: [], bucket: "small" }), /Pick 1 or 2 swings/);
  await assert.rejects(S.rangeFromSwings({ swings: [{ session: name, clip: "x" }], bucket: 5000 }), /bucket/);
});

test("'Practice this' before any swing asks for a swing first", async () => {
  await assert.rejects(S.rangePractice({ family: "head", bucket: "small" }), /Analyze a swing first/);
});

test("the drill library matches the Python server's answer", async () => {
  const d = await S.drills();
  assert.deepEqual(d.families, DRILLS.drills.families);
  assert.equal(d.session, null);
  for (const [id, expected] of Object.entries(DRILLS.drill)) {
    const { seen: _s, ...mine } = await S.drill(id);
    const { seen: _p, ...theirs } = expected;
    assert.deepEqual(mine, theirs, id);
  }
});

test("marking a drill seen stores it once; unknown drills are 404", async () => {
  await S.drillSeen("setup-reps");
  assert.deepEqual((await S.drillSeen("setup-reps")).seen, ["setup-reps"]);
  assert.equal((await S.drill("setup-reps")).seen, true);
  await assert.rejects(S.drill("not-a-drill"), (e) => e.status === 404);
});

test("a swing with a 3D body is matched to pros, scored against them, and shown in 3D", async () => {
  const pro = load("../engine/pro-3d.json");
  const body3d = { frames: pro.frames, events: pro.events, fps: 60, joints: 33 };
  S = createLocalServer({
    store: memoryStore(),
    analyze: async (f) => ({ ...(await fakeAnalyze(f)), body3d }),
    clock: () => day,
  });
  const name = await film();
  const s = await S.session(name);
  const clipName = s.swings[0].clip;
  const sw = await S.swing(name, clipName);
  assert.equal(sw.match.pros.length, 5);
  assert.equal(sw.has_3d, true);
  assert.deepEqual(s.match, sw.match);
  assert.notEqual(sw.ranges.hip_bend.p50, RANGES.hip_bend.p50);
  assert.deepEqual(sw.score, s.score); // one swing: the same score on both screens
  assert.equal((await S.swing3d(name, clipName)).id, clipName);
  assert.equal((await S.pro3d()).id, "pro");
  await assert.rejects(S.pro3d("12"), /Mac version/);
});

test("a swing with no 3D body says so", async () => {
  const name = await film();
  const s = await S.session(name);
  assert.equal(s.match, null);
  await assert.rejects(S.swing3d(name, s.swings[0].clip), /in 3D/);
});

test("a swing's video is kept for the replay, and only the newest six are", async () => {
  const name = await film([clip("a.mov")]);
  assert.equal((await S.swing(name, "a")).has_video, true);
  assert.equal(await (await S.videoBlob(name, "a")).text(), "video");
  assert.deepEqual((await S.lines(name, "a")).size, [10, 10]);
  assert.equal((await S.store.get("results", `${name}/a`)).lines, undefined); // kept once, with the video
  for (let i = 0; i < 6; i++) await film([clip("b.mov")]);
  assert.equal((await S.store.keys("videos")).length, 6);
  assert.equal((await S.swing(name, "a")).has_video, false);
  await assert.rejects(S.lines(name, "a"), (e) => e.status === 404);
  await assert.rejects(S.videoBlob(name, "a"), (e) => e instanceof HttpError && e.status === 404);
});

test("a swing added on its own counts toward progress and starts no range session", async () => {
  const name = (await S.addSwings([clip("a.mov"), clip("a.mov"), clip("broken.mov")])).name;
  assert.deepEqual((await S.overview()).adding, [name]);
  assert.equal((await S.addStatus(name)).running, true);
  await S.idle();
  const st = await S.addStatus(name);
  assert.ok(st.finished && st.skipped === 1);
  assert.equal((await S.session(name)).swing_count, 2); // two videos with one name are both kept
  assert.equal((await S.rangeCurrent()).current, null);
  assert.equal((await S.overview()).latest.name, name);
  await assert.rejects(S.addSwings([1, 2, 3, 4].map(() => clip())), (e) => e.status === 400);
});

test("the club goes with a range session, and an unknown one is refused", async () => {
  const { name } = await S.rangeCreate([clip()], "small", "wedge");
  await S.idle();
  assert.equal((await S.range(name)).club, "wedge");
  await assert.rejects(() => S.rangeCreate([clip()], "small", "putter"), HttpError);
});

test("a demo swing shows until the golfer adds their own, then leaves their progress", async () => {
  const { name: demo } = await S.addSwings([clip("demo.mp4")], { demo: true });
  await S.idle();
  assert.equal((await S.overview()).latest.name, demo);
  assert.equal((await S.history()).sessions[0].demo, true);
  const { name: own } = await S.addSwings([clip()]);
  await S.idle();
  const ov = await S.overview();
  assert.deepEqual(
    ov.history.map((h) => h.session),
    [own],
  );
  assert.equal((await S.session(own)).previous, null); // not compared with someone else's swing
  assert.equal((await S.swing(demo, "demo")).clip_base, "demo"); // still there to open
});

/** A server whose next swing's chest-over-toes score can be set, on a day that can move. */
function scripted() {
  let bad = true;
  let date = day;
  let running = 0,
    most = 0;
  const server = createLocalServer({
    store: memoryStore(),
    clock: () => date,
    analyze: async (file) => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 2));
      running--;
      const r = await fakeAnalyze(file);
      const key = SW.score.fix_first;
      if (!bad) r.metrics = { ...r.metrics, [key]: RANGES[key].p50 };
      return r;
    },
  });
  return {
    S: server,
    good: () => (bad = false),
    slip: () => (bad = true),
    nextDay: () => (date = new Date(date.getTime() + 86400000)),
    most: () => most,
  };
}

/** Film, do the first ball block, film the check swing, finish. */
async function practice(server, { club = "driver", check = true, coach = false } = {}) {
  const { name } = await server.rangeCreate([clip()], "small", club, coach);
  await server.idle();
  const r = await server.range(name);
  await server.rangeProgress(name, { block: 1, done: true });
  return {
    name,
    r,
    finish: async () => {
      if (check) {
        await server.rangeCheck(name, clip("check.mov"));
        await server.idle();
        await server.rangeCheckStatus(name);
      }
      return server.rangeFinish(name);
    },
  };
}

test("a passed swing check reaches Progress, Drills and the history", async () => {
  const x = scripted();
  const key = SW.score.fix_first;
  const p = await practice(x.S);
  assert.equal((await x.S.overview()).latest.score.fix_first.key, key);
  x.good();
  await p.finish();
  const { latest } = await x.S.overview();
  assert.equal(latest.checked.passed, true);
  assert.equal(latest.score.metrics.find((m) => m.key === key).urgency, 1);
  assert.notEqual(latest.score.fix_first?.key, key);
  const { faults, retest } = await x.S.progress();
  assert.deepEqual([faults[0].metric, faults[0].now, retest.metric], [key, 1, key]);
  assert.deepEqual(
    faults[0].points.map((q) => q.kind),
    ["swing", "check"],
  );
});

test("the next session retests the last fault: held moves on, slipped goes back to it", async () => {
  const x = scripted();
  const first = await practice(x.S);
  assert.equal(first.r.retest, null);
  x.good();
  await first.finish();
  x.nextDay();
  const second = await practice(x.S);
  assert.deepEqual(
    [second.r.retest.held, second.r.retest.streak, second.r.retest.days, second.r.retest.now],
    [true, 1, 1, 1],
  );
  assert.notEqual(second.r.plan.focus?.metric, SW.score.fix_first);

  const y = scripted();
  await (await practice(y.S)).finish(); // the check didn't pass either
  y.nextDay();
  const again = await practice(y.S);
  assert.deepEqual([again.r.retest.held, again.r.retest.streak, again.r.plan.reason], [false, 0, "retest"]);
  assert.equal(again.r.plan.focus.metric, SW.score.fix_first);
});

test("the club stays with a swing when it is used again", async () => {
  const { name } = await S.addSwings([clip("a.mov")], { club: "iron" });
  await S.idle();
  const r = await S.range(
    (await S.rangeFromSwings({ swings: [{ session: name, clip: "a" }], bucket: "small" })).name,
  );
  assert.equal(r.club, "iron");
  const address = await S.range((await S.rangePractice({ family: "address", bucket: "small" })).name);
  assert.match(address.plan.focus.warning, /With an iron/);
  await assert.rejects(S.addSwings([clip()], { club: "putter" }), (e) => e.status === 400);
});

test("practicing on a demo swing leaves no trace in the golfer's own progress", async () => {
  await S.addSwings([clip("demo.mp4")], { demo: true });
  await S.idle();
  const { name } = await S.rangePractice({ family: "address", bucket: "small" });
  await S.range(name);
  await S.rangeProgress(name, { block: 1, done: true });
  await S.rangeFinish(name);
  assert.equal((await S.history()).sessions.find((s) => s.session === name).demo, true);
  assert.deepEqual((await S.store.get("kv", "practice"))?.range_ladders ?? {}, {});
  assert.deepEqual((await S.progress()).faults, []);
  await S.addSwings([clip()]);
  await S.idle();
  assert.equal((await S.history()).sessions.length, 1); // the demo and its practice are both gone
  assert.deepEqual(
    (await S.swings()).swings.map((s) => s.demo),
    [false, true],
  );
});

test("two analyses started together take turns and get their own names and history rows", async () => {
  const x = scripted();
  const [a, b] = await Promise.all([x.S.addSwings([clip(), clip()]), x.S.addSwings([clip()])]);
  assert.notEqual(a.name, b.name);
  await x.S.idle();
  assert.equal(x.most(), 1);
  assert.equal((await x.S.overview()).history.length, 2);
});

test("a coach's assignment waits, is used once when chosen, and a bad one is refused", async () => {
  const item = { metric: "early_extension", drill: "setup-reps", rung: 2, note: "Slow!", date: "2026-12-27" };
  for (const bad of [
    { ...item, metric: "constructor" },
    { ...item, drill: "nope" },
    { ...item, rung: 9 },
    { ...item, note: "x".repeat(281) },
    { ...item, date: "today" },
  ])
    await assert.rejects(S.setCoach(bad), (e) => e.status === 400);
  await S.setCoach({ ...item, extra: "ignored" });
  assert.equal((await S.progress()).coach.extra, undefined);
  const own = await practice(S, { check: false });
  assert.notEqual(own.r.plan.reason, "coach");
  assert.ok((await S.progress()).coach, "still waiting: the golfer chose the app's pick");
  const { r } = await practice(S, { check: false, coach: true });
  assert.deepEqual([r.plan.reason, r.plan.focus.metric], ["coach", "early_extension"]);
  assert.equal(r.plan.blocks.find((b) => b.kind === "drill").steps[0].id, "setup-reps");
  assert.equal((await S.progress()).coach, null);
  await S.setCoach(item);
  assert.equal((await S.setCoach({})).coach, null);
});

test("a failed first video doesn't give its name to a later session", async () => {
  await film([clip("broken.mov")]);
  await film();
  const last = await film();
  assert.equal((await S.overview()).latest.name, last);
});
