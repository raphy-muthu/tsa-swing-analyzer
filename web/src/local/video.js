// Reads a swing video in the browser: MediaPipe pose on each frame, then the JS engine
// (engine/analyze.js), then the three phase photos. The browser version of pipeline.analyze_clip
// with fast=True plus analyze.py's frame_assets. Browser-only (video, canvas, Web Audio).
import { analyzePose, TIMING_ERRORS } from "../engine/analyze.js";
import { firstStrongClick } from "../engine/audio.js";
import { fillNans, mirror } from "../engine/data.js";
import { build3d } from "../engine/world.js";
import { within } from "./queue.js";

const UNREADABLE = "couldn't read this clip";
const LOAD_MS = 20000; // a video that hasn't opened by now never will
const SEEK_MS = 8000;
const SAMPLE_FPS = 60; // frames read per second of video (phone clips are 30-240 fps)
const MAX_FRAMES = 900; // longest stretch read at once (15 s at 60 fps)
const PHASES = [
  ["setup", "address"],
  ["top", "top"],
  ["impact", "impact"],
];

// ---------------------------------------------------------------- the pose model
const CDN = "https://storage.googleapis.com/mediapipe-models/pose_landmarker";
/** Where a pose model file is: the Mac server's copy, or Google's public copy when there's no server. */
export const modelUrl = (file, fromServer) =>
  fromServer ? `/models/${file}` : `${CDN}/${file.replace(/\.task$/, "")}/float16/1/${file}`;

let landmarker = null; // one model for every video, made on first use
let clock = 0; // MediaPipe needs timestamps that always go up, across videos too

async function getLandmarker(url) {
  if (landmarker) return landmarker;
  const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  const make = (delegate) =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: url, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
    });
  landmarker = await make("GPU").catch(() => make("CPU"));
  return landmarker;
}

// ---------------------------------------------------------------- audio and video helpers
/** The clip's sound as mono samples, or null when it has none (the impact click is in here). */
async function readAudio(file) {
  try {
    const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    const buf = await new Ctx(1, 1, 48000).decodeAudioData(await file.arrayBuffer());
    const mono = new Float32Array(buf.length);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < ch.length; i++) mono[i] += ch[i] / buf.numberOfChannels;
    }
    return { audio: mono, sr: buf.sampleRate };
  } catch {
    return { audio: null, sr: 48000 }; // no sound track, or a format the browser can't decode
  }
}

function openVideo(file) {
  const opened = new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = URL.createObjectURL(file);
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(new Error(UNREADABLE));
  });
  return within(LOAD_MS, opened, UNREADABLE);
}

const seek = (v, t) => {
  if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return Promise.resolve();
  const there = new Promise((resolve) => {
    v.onseeked = () => resolve();
    v.currentTime = t;
  });
  return within(SEEK_MS, there, UNREADABLE);
};

/** Pose on every frame between t0 and t1 seconds: px (pixels), body (3D, metres), ts (ms). */
async function readPose(v, lm, t0, t1, onFrame) {
  const W = v.videoWidth,
    H = v.videoHeight;
  const n = Math.min(MAX_FRAMES, Math.max(1, Math.floor((t1 - t0) * SAMPLE_FPS) + 1));
  const px = [],
    body = [],
    ts = [];
  for (let i = 0; i < n; i++) {
    const t = t0 + i / SAMPLE_FPS;
    await seek(v, t);
    clock += 1000 / SAMPLE_FPS;
    const found = lm.detectForVideo(v, clock);
    const pts = found.landmarks?.[0];
    const world = found.worldLandmarks?.[0];
    body.push(world ? world.map((q) => [q.x, q.y, q.z]) : Array.from({ length: 33 }, () => [NaN, NaN, NaN]));
    px.push(pts ? pts.map((q) => [q.x * W, q.y * H]) : Array.from({ length: 33 }, () => [NaN, NaN]));
    ts.push(t * 1000);
    onFrame?.(i + 1, n);
  }
  return { px, body, ts, W, H };
}

/** The body in every frame, for the replay (the same shape as swing/track.py). No plane: the club isn't
 * found in the browser. */
const linesOf = ({ ts, W, H }, filled) => ({
  size: [W, H],
  ms: ts.map((t) => Math.round(t * 10) / 10),
  points: filled.map((p) => p.flatMap(([x, y]) => [+(x / W).toFixed(4), +(y / H).toFixed(4)])),
  plane: null,
});

/** Port of report.crop_box: the body with room above the head for the club, 0.9 wide per 1 tall. */
export function cropBox(W, H, p, aspect = 0.9) {
  const ok = p.filter((q) => Number.isFinite(q[0]));
  if (ok.length < 10) return [0, 0, W, H];
  const ys = ok.map((q) => q[1]);
  const y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const body = Math.max(y1 - y0, 1);
  const top = y0 - 0.55 * body,
    bot = y1 + 0.12 * body;
  const h = bot - top,
    w = h * aspect;
  const xs = ok.map((q) => q[0]).sort((a, b) => a - b);
  const m = xs.length >> 1;
  const cx = xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
  const clip = (x, lo, hi) => Math.min(Math.max(x, lo), hi);
  const x0 = Math.trunc(clip(cx - w / 2, 0, Math.max(0, W - w)));
  const yc = Math.trunc(clip(top, 0, Math.max(0, H - h)));
  return [x0, yc, Math.trunc(Math.min(W, x0 + w)), Math.trunc(Math.min(H, yc + h))];
}

/** Port of pipeline.frame_assets: the cropped frame as a JPEG, the keypoints within it, the crop box. */
async function frameAssets(v, tMs, p, height = 900) {
  await seek(v, tMs / 1000);
  const [x0, y0, x1, y1] = cropBox(v.videoWidth, v.videoHeight, p);
  const scale = height / (y1 - y0);
  const c = document.createElement("canvas");
  c.width = Math.round((x1 - x0) * scale);
  c.height = height;
  c.getContext("2d").drawImage(v, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
  const jpg = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
  const r4 = (x) => Math.round(x * 1e4) / 1e4;
  const kp = p.map((q) =>
    Number.isFinite(q[0]) ? [r4((q[0] - x0) / (x1 - x0)), r4((q[1] - y0) / (y1 - y0))] : null,
  );
  return { jpg, kp, box: [x0, y0, x1, y1] };
}

/**
 * Analyze one swing video in the browser.
 * @param {Blob} file the video
 * @param {object} o
 * @param {object} o.ranges the pro ranges
 * @param {string} o.model URL of the pose model file
 * @param {boolean} [o.fast] read only from 2.2 s before to 0.9 s after the impact click (range mode)
 * @param {(done: number, total: number) => void} [o.onFrame] progress while reading frames
 * @returns {Promise<object>} analyzePose()'s result plus images {phase: Blob}, keypoints, crops, lines,
 *   body3d (engine/world.js); or {error} when the swing can't be measured
 */
export async function analyzeVideo(file, { ranges, model, fast = true, onFrame }) {
  const [lm, v, { audio, sr }] = await Promise.all([
    getLandmarker(model).catch(() => {
      throw new Error("the pose model didn't load");
    }),
    openVideo(file),
    readAudio(file),
  ]);
  try {
    const dur = v.duration;
    let t0 = 0,
      t1 = dur;
    const click = fast && audio ? firstStrongClick(audio, sr) : null;
    if (click != null) {
      t0 = Math.max(0, (click - 2200) / 1000);
      t1 = Math.min(dur, (click + 900) / 1000);
    }
    let pose = await readPose(v, lm, t0, t1, onFrame);
    let r = analyzePose({ px: pose.px, ts: pose.ts, W: pose.W, ranges, audio, sr });
    // The loudest click wasn't this swing (someone else's shot, a beep): read the whole clip.
    if (click != null && TIMING_ERRORS.includes(r.error)) {
      pose = await readPose(v, lm, 0, dur, onFrame);
      r = analyzePose({ px: pose.px, ts: pose.ts, W: pose.W, ranges, audio, sr });
    }
    if (r.error) return { error: r.error };
    const filled = fillNans(pose.px);
    const out = { ...r, fps: SAMPLE_FPS, stride: 1, plane: {}, images: {}, keypoints: {}, crops: {} };
    out.lines = linesOf(pose, filled);
    out.body3d = build3d("you", r, r.lefty ? mirror(filled, pose.W) : filled, pose.body, SAMPLE_FPS);
    for (const [ph, ev] of PHASES) {
      const i = r.events[ev];
      const a = await frameAssets(v, pose.ts[i], filled[i]);
      if (!a.jpg) continue;
      out.images[ph] = a.jpg;
      out.keypoints[ph] = a.kp;
      out.crops[ph] = a.box;
    }
    return out;
  } finally {
    URL.revokeObjectURL(v.src);
    v.removeAttribute("src");
  }
}
