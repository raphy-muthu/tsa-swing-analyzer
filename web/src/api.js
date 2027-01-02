// Every call the app makes to the analysis engine. Screens only call `api.*`, so they don't need to
// know where the engine runs:
//   "server"  the Python server on the Mac (server.py, routes/*.py): the full engine, with 3D
//   "browser" the engine in this page (local/server.js), data kept in this browser (IndexedDB)
// The app uses the Mac server when one answers, and the browser engine when none does (for example
// on a website with no server behind it). Add ?engine=browser or ?engine=server to the address to
// choose one for this browser; ?engine=auto goes back to choosing by itself.
import { RANGES } from "./engine/practice.js";
import { createLocalServer, HttpError } from "./local/server.js";
import { idbStore, memoryStore } from "./local/store.js";
import { analyzeVideo, modelUrl } from "./local/video.js";

const CHOICE = "swing.engine";
const MODELS = ["pose_landmarker_full.task", "pose_landmarker_lite.task", "pose_landmarker_heavy.task"];

// ---------------------------------------------------------------- which engine
function chosenEngine() {
  try {
    const q = new URLSearchParams(window.location.search).get("engine");
    if (q === "auto") localStorage.removeItem(CHOICE);
    else if (q === "browser" || q === "server") localStorage.setItem(CHOICE, q);
    return localStorage.getItem(CHOICE);
  } catch {
    return null; // private mode: choose automatically
  }
}

async function serverAnswers() {
  try {
    const r = await fetch("/api/overview", { signal: AbortSignal.timeout(3000) });
    return typeof (await r.json()).api_version === "number";
  } catch {
    return false; // no server, or a static website that sent back its page instead of JSON
  }
}

let mode = null; // "server" | "browser", once known
const ready = (async () => {
  mode = chosenEngine() || ((await serverAnswers()) ? "server" : "browser");
  return mode;
})();

// ---------------------------------------------------------------- the browser engine
let serverModels = null; // the Mac server's model files, when it is reachable
async function modelsOnServer() {
  if (serverModels) return serverModels;
  try {
    serverModels = (await (await fetch("/api/models")).json()).models || [];
  } catch {
    serverModels = [];
  }
  return serverModels;
}

let localServer = null;
function local() {
  if (!localServer) {
    const store = typeof indexedDB === "undefined" ? memoryStore() : idbStore();
    localServer = createLocalServer({
      store,
      analyze: async (file, o) => {
        const heavy = "pose_landmarker_heavy.task"; // the same model the Python engine uses
        const model = modelUrl(heavy, (await modelsOnServer()).includes(heavy));
        return analyzeVideo(file, { ...o, ranges: RANGES, model });
      },
    });
  }
  return localServer;
}

// Photos are Blobs in IndexedDB; <img> needs a URL, so each session's photos get object URLs
// when its data is loaded. api.image() then finds them.
const photoUrls = new Map(); // "<session>/<file>" -> blob: URL
async function loadPhotos(name) {
  const S = local();
  for (const file of await S.imageKeys(name)) {
    const key = `${name}/${file}`;
    if (!photoUrls.has(key)) photoUrls.set(key, URL.createObjectURL(await S.imageBlob(name, file)));
  }
}

// ---------------------------------------------------------------- the Mac server
async function get(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Request failed (${r.status})`);
  return r.json();
}

async function post(path, body) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Request failed (${r.status})`);
  return r.json();
}

const enc = encodeURIComponent;

/** One call that goes to the Mac server (`remote`) or the browser engine (`inBrowser`). */
const call =
  (remote, inBrowser) =>
  async (...args) =>
    (await ready) === "server" ? remote(...args) : inBrowser(local(), ...args);

/** Like `call`, and loads the session's photos first in the browser (for screens with photos). */
const withPhotos = (remote, inBrowser) =>
  call(remote, async (S, name, ...rest) => {
    const out = await inBrowser(S, name, ...rest);
    await loadPhotos(name);
    return out;
  });

export const api = {
  /** "server" or "browser": where the engine runs. */
  engine: () => ready,

  overview: call(
    () => get("/api/overview"),
    (S) => S.overview(),
  ),
  /** {faults, retest, coach}: each fault's trend, what the next session retests, a waiting assignment. */
  progress: call(
    () => get("/api/progress"),
    (S) => S.progress(),
  ),
  /** Save a coach's assignment for the next range session; {} removes it. */
  setCoach: call(
    (item) => post("/api/coach", item),
    (S, item) => S.setCoach(item),
  ),
  history: call(
    () => get("/api/history"),
    (S) => S.history(),
  ),
  ranges: call(
    () => get("/api/ranges"),
    (S) => S.ranges(),
  ),
  session: withPhotos(
    (name) => get(`/api/sessions/${enc(name)}`),
    (S, name) => S.session(name),
  ),
  swing: withPhotos(
    (name, clip) => get(`/api/sessions/${enc(name)}/swings/${enc(clip)}`),
    (S, name, clip) => S.swing(name, clip),
  ),
  /** URL of a phase photo. In the browser, the session's data must be loaded first. */
  image: (name, file) =>
    mode === "browser"
      ? photoUrls.get(`${name}/${file}`) || ""
      : `/api/sessions/${enc(name)}/images/${enc(file)}`,
  rangeCurrent: call(
    () => get("/api/range"),
    (S) => S.rangeCurrent(),
  ),
  swings: call(
    () => get("/api/swings"),
    (S) => S.swings(),
  ),
  /** How far the analysis of added swings is. */
  addStatus: call(
    (name) => get(`/api/sessions/${enc(name)}/status`),
    (S, name) => S.addStatus(name),
  ),
  drills: call(
    () => get("/api/drills"),
    (S) => S.drills(),
  ),
  proPose: call(
    () => get("/api/pro-pose"),
    (S) => S.proPose(),
  ),
  /** One real pro's photos for Compare; only a computer that built them has any. */
  proPhotos: call(
    (id) => get(`/api/pros/${enc(id)}`),
    (S, id) => S.proPhotos(id),
  ),
  proPhoto: (id, file) => `/api/pros/${enc(id)}/${enc(file)}`,
  pro3d: call(
    (id) => get(id ? `/api/pro-3d/${enc(id)}` : "/api/pro-3d"),
    (S, id) => S.pro3d(id),
  ),
  swing3d: call(
    (name, clip) => get(`/api/sessions/${enc(name)}/swings/${enc(clip)}/3d`),
    (S, name, clip) => S.swing3d(name, clip),
  ),
  /** Your body in every frame of a swing's video: {size, ms, points, plane}. */
  lines: call(
    (name, clip) => get(`/api/sessions/${enc(name)}/swings/${enc(clip)}/lines`),
    (S, name, clip) => S.lines(name, clip),
  ),
  /** URL of a swing's video. In the browser it is a blob: URL, which the caller must revoke. */
  videoUrl: call(
    async (name, clip) => `/api/sessions/${enc(name)}/swings/${enc(clip)}/video`,
    async (S, name, clip) => URL.createObjectURL(await S.videoBlob(name, clip)),
  ),
  drill: call(
    (id) => get(`/api/drills/${enc(id)}`),
    (S, id) => S.drill(id),
  ),
  drillSeen: call(
    (id) => post(`/api/drills/${enc(id)}/seen`, {}),
    (S, id) => S.drillSeen(id),
  ),
  rangePractice: call(
    (family, metric, bucket) => post("/api/range/practice", { family, metric, bucket }),
    (S, family, metric, bucket) => S.rangePractice({ family, metric, bucket }),
  ),
  rangeFromSwings: call(
    (swings, bucket, coach) => post("/api/range/from-swings", { swings, bucket, coach }),
    (S, swings, bucket, coach) => S.rangeFromSwings({ swings, bucket, coach }),
  ),
  range: withPhotos(
    (name) => get(`/api/range/${enc(name)}`),
    (S, name) => S.range(name),
  ),
  rangeProgress: call(
    (name, item) => post(`/api/range/${enc(name)}/progress`, item),
    (S, name, item) => S.rangeProgress(name, item),
  ),
  rangeFinish: call(
    (name) => post(`/api/range/${enc(name)}/finish`, {}),
    (S, name) => S.rangeFinish(name),
  ),
  rangeCheckStatus: withPhotos(
    (name) => get(`/api/range/${enc(name)}/check`),
    (S, name) => S.rangeCheckStatus(name),
  ),

  /** Pose model files for the live camera, best for live use first. */
  models: call(
    () => get("/api/models"),
    async () => ({ models: MODELS }),
  ),
  /** URL of a pose model file from api.models(). */
  modelUrl: (file) => modelUrl(file, mode !== "browser"),

  /**
   * Send videos: path "/api/range" (form: clips, bucket, club, coach) starts a range session,
   * "/api/swings" (form: clips, club, demo) analyzes swings on their own, and
   * "/api/range/<name>/check" (form: clip) scores its check swing. In the browser nothing is
   * uploaded: the videos are read right here, so progress jumps straight to 100%.
   */
  async upload(form, onProgress, path = "/api/sessions") {
    if ((await ready) === "browser") {
      const S = local();
      onProgress(1);
      if (path === "/api/range")
        return S.rangeCreate(
          form.getAll("clips"),
          form.get("bucket") || "medium",
          form.get("club") || "driver",
          form.has("coach"),
        );
      if (path === "/api/swings")
        return S.addSwings(form.getAll("clips"), {
          club: form.get("club") || "driver",
          demo: form.has("demo"),
        });
      const m = path.match(/^\/api\/range\/([^/]+)\/check$/);
      if (m) return S.rangeCheck(decodeURIComponent(m[1]), form.get("clip"));
      throw new HttpError(404, "The browser engine can't do this yet.");
    }
    // Upload with progress (fetch can't report upload progress; XHR can).
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open("POST", path);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      x.onload = () => {
        let body = {};
        try {
          body = JSON.parse(x.responseText);
        } catch {
          /* not JSON */
        }
        x.status < 300 ? resolve(body) : reject(new Error(body.detail || `Upload failed (${x.status})`));
      };
      x.onerror = () =>
        reject(
          new Error(
            "Upload failed. Check that the computer running Swing Analyzer is on and on the same Wi-Fi.",
          ),
        );
      x.send(form);
    });
  },
};
