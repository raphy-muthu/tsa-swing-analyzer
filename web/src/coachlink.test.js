import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import {
  BAD_LINK,
  decodeAssignment,
  decodeSwing,
  encodeAssignment,
  encodeSwing,
  linkFor,
  NOTE_MAX,
  onlyNearby,
} from "./coachlink.js";
import { RANGES } from "./engine/practice.js";
import { score } from "./engine/scoring.js";

const SW = JSON.parse(
  readFileSync(new URL("./engine/__fixtures__/swing_img1384.json", import.meta.url), "utf8"),
);
const sc = score(SW.metrics, RANGES);
const body = (ph) => SW.px[SW.events_phone[ph]].map(([x, y]) => [x / SW.W, y / SW.H]);
const session = {
  name: "2026-12-27_range3",
  score: sc,
  keypoints: { setup: body("address"), top: body("top"), impact: body("impact") },
  crops: { setup: [0, 0, 900, 1000], top: [0, 0, 900, 1000], impact: [0, 0, 900, 1000] },
  images: { setup: "secret.jpg" },
};
const range = {
  plan: {
    focus: { metric: sc.fix_first.key },
    blocks: [
      { kind: "warmup", steps: [{ id: "warm-up" }] },
      { kind: "drill", steps: [{ id: "setup-reps" }] },
      { kind: "feel", steps: [{ id: "post-up-at-impact" }] },
    ],
  },
  progress: [{ done: true }, { done: true }, { done: false }],
  check: { start_urgency: 7, urgency: 3, passed: true },
};
const raw = (obj) => deflateRawSync(JSON.stringify(obj)).toString("base64url");
const refuses = (p) => assert.rejects(p, new RegExp(BAD_LINK.slice(0, 20)));

test("a swing survives the trip through a link that fits in a message", async () => {
  const text = await encodeSwing(session, range);
  assert.ok(text.length < 3000, `${text.length} characters`);
  assert.match(text, /^[A-Za-z0-9_-]+$/);
  const got = await decodeSwing(text);
  assert.equal(got.date, "2026-12-27");
  assert.equal(got.fixFirst, sc.fix_first.key);
  assert.equal(got.metrics.length, sc.metrics.length);
  assert.deepEqual(got.drills, ["setup-reps"]);
  assert.deepEqual(got.check, { metric: sc.fix_first.key, start: 7, now: 3, passed: true });
  for (const j of [0, 16, 32])
    for (const i of [0, 1])
      assert.ok(Math.abs(got.keypoints.top[j][i] - session.keypoints.top[j][i]) < 0.001);
});

test("a link holds no photo names or session names", async () => {
  const { inflateRawSync } = await import("node:zlib");
  const json = inflateRawSync(Buffer.from(await encodeSwing(session, range), "base64url")).toString();
  assert.ok(!/secret|range3|jpg/.test(json));
});

test("missing body points stay missing", async () => {
  const kp = session.keypoints.setup.map((p, i) => (i === 31 ? null : p));
  const got = await decodeSwing(
    await encodeSwing({ ...session, keypoints: { ...session.keypoints, setup: kp } }),
  );
  assert.equal(got.keypoints.setup[31], null);
  assert.equal(got.check, null);
});

test("damaged, oversize, unknown and made-up swing links are refused", async () => {
  const good = JSON.parse(
    (await import("node:zlib")).inflateRawSync(Buffer.from(await encodeSwing(session), "base64url")),
  );
  await decodeSwing(raw(good)); // the starting point is fine
  for (const bad of [
    { ...good, v: 2 },
    { ...good, d: "yesterday" },
    { ...good, m: [["constructor", 5, 0]] },
    { ...good, m: [[good.m[0][0], 50, 0]] },
    { ...good, m: [] },
    { ...good, r: ["<script>"] },
    { ...good, f: "nope" },
    { ...good, k: [[1], [1], [1]] },
    { ...good, k: good.k.map((p) => p.map(() => "x")) },
    { ...good, b: [[0, 0, 0, 0], null, null] },
    { ...good, c: [good.m[0][0], 5] },
    { ...good, pad: "x".repeat(200000) }, // unpacks to far more than a real link
    null,
  ])
    await refuses(decodeSwing(raw(bad)));
  for (const text of ["", null, "!!!", "abcd", "A".repeat(13000)]) await refuses(decodeSwing(text));
});

test("a coach's answer makes the trip, and a bad one is refused both ways", async () => {
  const a = {
    metric: "hip_bend",
    drill: "setup-reps",
    rung: 2,
    note: "Hips back first 👍 <b>",
    date: "2026-12-27",
  };
  assert.deepEqual(await decodeAssignment(await encodeAssignment(a)), a);
  await assert.rejects(encodeAssignment({ ...a, note: "x".repeat(NOTE_MAX + 1) }));
  await assert.rejects(encodeAssignment({ ...a, drill: "nope" }));
  await refuses(decodeAssignment(raw({ v: 1, a: ["hip_bend", "setup-reps", 7, "", "2026-12-27"] })));
  await refuses(decodeAssignment(raw({ v: 1 })));
  await refuses(decodeAssignment(await encodeSwing(session))); // the other kind of link
});

test("the address keeps the page it came from, and knows when it only works nearby", () => {
  const at = { origin: "https://example.com", pathname: "/golf/" };
  assert.equal(linkFor("coach", "abc", at), "https://example.com/golf/#/coach?d=abc");
  for (const h of ["localhost", "192.168.1.20", "10.0.0.4", "172.20.1.1", "my-mac.local"])
    assert.ok(onlyNearby(h), h);
  for (const h of ["example.com", "172.67.1.1", "raphy.github.io"]) assert.ok(!onlyNearby(h), h);
});
