// Every call the app makes to the analysis engine. If the engine changes, only server.py
// has to keep these shapes stable.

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

export const api = {
  overview: () => get("/api/overview"),
  session: (name) => get(`/api/sessions/${encodeURIComponent(name)}`),
  swing: (name, clip) => get(`/api/sessions/${encodeURIComponent(name)}/swings/${encodeURIComponent(clip)}`),
  image: (name, file) => `/api/sessions/${encodeURIComponent(name)}/images/${encodeURIComponent(file)}`,
  rangeCurrent: () => get("/api/range"),
  swings: () => get("/api/swings"),
  drills: () => get("/api/drills"),
  proPose: () => get("/api/pro-pose"),
  pro3d: (id) => get(id ? `/api/pro-3d/${encodeURIComponent(id)}` : "/api/pro-3d"),
  swing3d: (name) => get(`/api/sessions/${encodeURIComponent(name)}/3d`),
  drill: (id) => get(`/api/drills/${encodeURIComponent(id)}`),
  drillSeen: (id) => post(`/api/drills/${encodeURIComponent(id)}/seen`, {}),
  rangePractice: (family, metric, bucket) => post("/api/range/practice", { family, metric, bucket }),
  rangeFromSwings: (swings, bucket) => post("/api/range/from-swings", { swings, bucket }),
  range: (name) => get(`/api/range/${encodeURIComponent(name)}`),
  rangeProgress: (name, item) => post(`/api/range/${encodeURIComponent(name)}/progress`, item),
  rangeFinish: (name) => post(`/api/range/${encodeURIComponent(name)}/finish`, {}),
  rangeCheckStatus: (name) => get(`/api/range/${encodeURIComponent(name)}/check`),

  // Upload with progress (fetch can't report upload progress; XHR can).
  upload(form, onProgress, path = "/api/sessions") {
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
