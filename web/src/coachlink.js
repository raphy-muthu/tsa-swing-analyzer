// The coach link: a swing's numbers and stick figures packed into a web address, and the coach's answer
// packed into another. Nothing is uploaded and nobody needs an account: the link itself is the data.
// Browsers never send the part of an address after "#" to a server.
//
//   #/coach?d=...   golfer to coach: date, scores, fix-first, drills done, swing check, body points
//   #/assign?d=...  coach to golfer: what to work on, one drill, its level, a note
//
// JSON -> deflate -> base64url. A link can be written by anyone, so everything read from one is checked, and
// a link that isn't exactly right is refused. No names, photos or videos go in.
import { allDrills, RUNGS } from "./engine/practice.js";
import { METRICS } from "./engine/scoring.js";

export const VERSION = 1;
export const NOTE_MAX = 280;
export const PHASES = ["setup", "top", "impact"];
const MAX_LINK = 12000; // characters
const MAX_JSON = 40000; // bytes once unpacked, so a small link can't unpack into a huge one
/** The body points the figure needs (MediaPipe numbers): head, arms, body, legs, feet. */
const JOINTS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
export const BAD_LINK = "This link is damaged or from a different version of the app. Ask for a new one.";

const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const isDate = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
const isMetric = (x) => typeof x === "string" && Object.hasOwn(METRICS, x);
const isDrill = (x) => typeof x === "string" && Object.hasOwn(allDrills(), x);
const list = (x, max, ok) => Array.isArray(x) && x.length <= max && x.every(ok);

// ---------------------------------------------------------------- packing
async function through(bytes, stream, max = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      reader.cancel().catch(() => {});
      throw new Error("too big");
    }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

async function pack(obj) {
  const zipped = await through(
    new TextEncoder().encode(JSON.stringify(obj)),
    new CompressionStream("deflate-raw"),
  );
  const chars = Array.from(zipped, (b) => String.fromCharCode(b)).join("");
  return btoa(chars).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function unpack(text) {
  if (typeof text !== "string" || !text || text.length > MAX_LINK) throw new Error("size");
  const chars = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const zipped = Uint8Array.from(chars, (c) => c.charCodeAt(0));
  const json = await through(zipped, new DecompressionStream("deflate-raw"), MAX_JSON);
  const obj = JSON.parse(new TextDecoder().decode(json));
  if (obj?.v !== VERSION) throw new Error("version");
  return obj;
}

// ---------------------------------------------------------------- golfer to coach
/**
 * @param {object} session api.session(): name, score, keypoints, crops
 * @param {object|null} range api.range() of the same session, when it was a range session
 * @returns {Promise<string>} the text after "d="
 */
export function encodeSwing(session, range = null) {
  const plan = range?.plan;
  const done = (plan?.blocks || []).filter((b, i) => range.progress?.[i]?.done);
  const drills = [
    ...new Set(
      done.filter((b) => ["hold", "drill", "feel"].includes(b.kind)).flatMap((b) => b.steps[0]?.id ?? []),
    ),
  ].filter(isDrill);
  const c = range?.check;
  const points = (kp) =>
    JOINTS.flatMap((j) =>
      kp?.[j] ? kp[j].map((x) => Math.round(Math.max(-0.5, Math.min(1.5, x)) * 1000)) : [null, null],
    );
  return pack({
    v: VERSION,
    d: session.name.slice(0, 10),
    m: session.score.metrics.map((m) => [m.key, m.rank_urgency ?? m.urgency, m.side ?? 0]),
    f: session.score.fix_first?.key ?? null,
    r: drills,
    c: c && plan.focus ? [plan.focus.metric, c.start_urgency, c.urgency, c.passed ? 1 : 0] : null,
    k: PHASES.map((ph) => points(session.keypoints?.[ph])),
    b: PHASES.map((ph) => session.crops?.[ph]?.map(Math.round) ?? null),
  });
}

/**
 * Reads a swing link. Throws Error(BAD_LINK) unless every field is what encodeSwing writes.
 * @returns {Promise<{date: string, metrics: {key: string, urgency: number, side: number}[], fixFirst: string|null,
 *   drills: string[], check: object|null, keypoints: object, crops: object}>}
 */
export async function decodeSwing(text) {
  try {
    const { d, m, f, r, c, k, b } = await unpack(text);
    const point = (x) => x === null || isInt(x, -500, 1500);
    const ok =
      isDate(d) &&
      list(
        m,
        20,
        (x) => list(x, 3, () => true) && isMetric(x[0]) && isInt(x[1], 1, 10) && isInt(x[2], -1, 1),
      ) &&
      m.length > 0 &&
      (f === null || m.some(([key]) => key === f)) &&
      list(r, 12, isDrill) &&
      (c === null ||
        (list(c, 4, () => true) &&
          isMetric(c[0]) &&
          isInt(c[1], 0, 10) &&
          isInt(c[2], 1, 10) &&
          isInt(c[3], 0, 1))) &&
      list(k, 3, (p) => list(p, JOINTS.length * 2, point) && p.length === JOINTS.length * 2) &&
      k.length === 3 &&
      list(
        b,
        3,
        (x) =>
          x === null ||
          (list(x, 4, (n) => isInt(n, 0, 20000)) && x.length === 4 && x[2] > x[0] && x[3] > x[1]),
      ) &&
      b.length === 3;
    if (!ok) throw new Error("fields");
    const body = (p) => {
      const kp = Array.from({ length: 33 }, () => null);
      JOINTS.forEach((j, i) => {
        if (p[2 * i] !== null && p[2 * i + 1] !== null) kp[j] = [p[2 * i] / 1000, p[2 * i + 1] / 1000];
      });
      return kp;
    };
    return {
      date: d,
      metrics: m.map(([key, urgency, side]) => ({ key, urgency, side })),
      fixFirst: f,
      drills: r,
      check: c && { metric: c[0], start: c[1], now: c[2], passed: c[3] === 1 },
      keypoints: Object.fromEntries(PHASES.map((ph, i) => [ph, body(k[i])])),
      crops: Object.fromEntries(PHASES.map((ph, i) => [ph, b[i]]).filter(([, x]) => x)),
    };
  } catch {
    throw new Error(BAD_LINK);
  }
}

// ---------------------------------------------------------------- coach to golfer
/** Only the known fields of an assignment, or null when one of them can't be right. */
export function validAssignment(a) {
  const { metric, drill, rung, note, date } = a || {};
  const ok =
    isMetric(metric) &&
    isDrill(drill) &&
    typeof rung === "number" &&
    Object.hasOwn(RUNGS, rung) &&
    typeof note === "string" &&
    note.length <= NOTE_MAX &&
    isDate(date);
  return ok ? { metric, drill, rung, note, date } : null;
}

/** @param {{metric: string, drill: string, rung: number, note: string, date: string}} a */
export async function encodeAssignment(a) {
  const { metric, drill, rung, note, date } = validAssignment(a) || {};
  if (!metric) throw new Error("Pick a drill, and keep the note under 280 characters.");
  return pack({ v: VERSION, a: [metric, drill, rung, note, date] });
}

/**
 * Reads a coach's answer out of a link.
 * @param {string} text the d= part of the link
 * @returns {Promise<object>} the checked assignment; throws BAD_LINK if it is damaged
 */
export async function decodeAssignment(text) {
  let a = null;
  try {
    const [metric, drill, rung, note, date] = (await unpack(text)).a;
    a = validAssignment({ metric, drill, rung, note, date });
  } catch {
    /* refused below */
  }
  if (!a) throw new Error(BAD_LINK);
  return a;
}

// ---------------------------------------------------------------- the address
/** The full address of a link. page: "coach" or "assign". */
export const linkFor = (page, data, base = window.location) =>
  `${base.origin}${base.pathname}#/${page}?d=${data}`;

/** Does this address only work on this computer or Wi-Fi (a Mac running the app, not a website)? */
export const onlyNearby = (host) =>
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/.test(host) || host.endsWith(".local");
