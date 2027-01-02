// Swing check camera: the whole frame (contain), dark on purpose. The phone watches for you to be in
// frame (feet and head) and says how to move the phone (engine/camcheck.js), then records on its own: it starts recording as soon as you're framed, marks
// the swing when the hands move fast and rise above the shoulders, and stops ~1.5 s after you settle
// into the finish. Fallbacks: "Record myself" (start/stop) and "Choose a video".
//
// framing -> ready -> recording -> saved (parent shows "Got it. Measuring…" until the result is back)
// again: after each swing, go back to watching for the next one instead of stopping (Range start
// films 1 or 2 swings this way). extra: buttons the parent adds to the bottom bar.
import { useEffect, useRef, useState } from "react";
import { api as engine } from "../api.js";
import { checkCamera, steady, TIPS } from "../engine/camcheck.js";
import { Icon } from "../icons.jsx";

const COPY = {
  starting: { status: "Starting the camera…", hint: "Phone on your bag, down the target line" },
  framing: { status: TIPS.feet, hint: "Phone on your bag, down the target line" },
  nobody: { status: TIPS.nobody, hint: "Phone on your bag, down the target line" },
  ready: { status: "Good spot. Swing when ready.", hint: "It starts recording when you swing" },
  recording: { status: "Recording", hint: "Hold your finish" },
  manual: { status: "Recording", hint: "Tap Stop after your finish" },
  saved: { status: "Got it. Measuring…", hint: "" },
};
const FAST = 0.05; // wrist speed, torso lengths per frame: a swing
const SETTLE_MS = 1500; // still this long after the swing = done
const MAX_WAIT_MS = 25000; // restart the waiting recording so clips stay short

const mime = () => {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["video/mp4", "video/webm;codecs=vp9", "video/webm"])
    if (MediaRecorder.isTypeSupported(t)) return t;
  return "";
};

/**
 * The camera that films a swing by itself.
 * @param {object} props
 * @param {string} props.label what is being filmed; step and hint add to it
 * @param {"saved"|null} props.state set by the parent while it handles a clip
 * @param {(clip: File) => void} props.onClip gets each filmed or chosen video
 * @param {boolean} [props.again] keep watching for another swing after each one
 * @param {object} [props.extra] more buttons for the bottom bar
 */
export default function SwingCam({
  label,
  step,
  hint,
  state: outer,
  error,
  onClip,
  onClose,
  again = false,
  extra = null,
}) {
  const video = useRef(null),
    file = useRef(null);
  const [st, setSt] = useState("starting");
  const [err, setErr] = useState(null);
  const [tip, setTip] = useState(null); // how to move the phone: a key of TIPS, or null
  const rec = useRef(null);
  const api = useRef({});
  const more = useRef(again);
  more.current = again;
  const cb = useRef(onClip); // the effect below runs once; always call the latest
  cb.current = onClip;
  const state = outer || st;

  useEffect(() => {
    let stop = false,
      stream,
      lm,
      raf,
      lock;
    const s = {
      phase: "framing",
      framedSince: 0,
      prev: null,
      swingAt: 0,
      top: false,
      stillSince: 0,
      recAt: 0,
      tip: null,
      hold: steady(),
    };
    navigator.wakeLock
      ?.request("screen")
      .then((l) => {
        lock = l;
      })
      .catch(() => {});

    const startRec = () => {
      const type = mime();
      if (type === null || !stream) return false;
      const chunks = [];
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        if (r.discard) return;
        const t = r.mimeType || type || "video/webm";
        cb.current(
          new File([new Blob(chunks, { type: t })], `check.${t.includes("mp4") ? "mp4" : "webm"}`, {
            type: t,
          }),
        );
      };
      r.start(250);
      rec.current = r;
      s.recAt = performance.now();
      return true;
    };
    const stopRec = (discard) => {
      const r = rec.current;
      rec.current = null;
      if (r && r.state !== "inactive") {
        r.discard = discard;
        r.stop();
      }
    };
    api.current = {
      manual: () => {
        stopRec(true);
        if (startRec()) {
          s.phase = "manual";
          setSt("manual");
        }
      },
      stop: () => {
        stopRec(false);
        if (more.current) {
          // watch for the next swing
          Object.assign(s, { phase: "framing", framedSince: 0, prev: null, top: false, stillSince: 0 });
          setSt("framing");
        } else {
          s.phase = "saved";
          setSt("saved");
        }
      },
    };

    const step = (p, now) => {
      if (s.phase === "saved" || s.phase === "manual") return;
      if (s.phase === "framing" || s.phase === "nobody" || s.phase === "ready") {
        const v = video.current;
        const cam = checkCamera(p, v.videoWidth, v.videoHeight);
        const show = s.hold(cam.tip, now);
        if (show !== s.tip) {
          s.tip = show;
          setTip(show);
        }
        if (!cam.usable) {
          s.framedSince = 0;
          const ph = cam.tip === "nobody" ? "nobody" : "framing";
          if (s.phase !== ph) {
            s.phase = ph;
            setSt(ph);
            stopRec(true);
          }
          return;
        }
        if (!s.framedSince) s.framedSince = now;
        if (s.phase !== "ready" && now - s.framedSince > 800) {
          s.phase = "ready";
          setSt("ready");
          startRec();
        }
        if (s.phase === "ready" && rec.current && now - s.recAt > MAX_WAIT_MS) {
          stopRec(true);
          startRec();
        }
      }
      if (s.phase !== "ready" && s.phase !== "recording") return;
      if (!p) return;
      const torso =
        Math.hypot(
          (p[11].x + p[12].x - p[23].x - p[24].x) / 2,
          (p[11].y + p[12].y - p[23].y - p[24].y) / 2,
        ) || 0.25;
      const w = { x: (p[15].x + p[16].x) / 2, y: (p[15].y + p[16].y) / 2 };
      const v = s.prev ? Math.hypot(w.x - s.prev.x, w.y - s.prev.y) / torso : 0;
      s.prev = w;
      const above = w.y < Math.min(p[11].y, p[12].y);
      if (s.phase === "ready" && v > FAST) {
        s.phase = "recording";
        s.swingAt = now;
        s.top = above;
        setSt("recording");
      }
      if (s.phase === "recording") {
        if (above) s.top = true;
        if (v > FAST / 3) s.stillSince = 0;
        else if (!s.stillSince) s.stillSince = now;
        if (s.top && s.stillSince && now - s.stillSince > SETTLE_MS) api.current.stop();
        else if (!s.top && s.stillSince && now - s.stillSince > SETTLE_MS) {
          s.phase = "ready";
          setSt("ready");
        } // a waggle, not a swing
        else if (now - s.swingAt > 12000) api.current.stop();
      }
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw new Error(
            window.isSecureContext
              ? "This browser can't open the camera. Choose a video instead."
              : "The camera needs a secure connection. On your phone, open the https:// address that the Terminal printed.",
          );
        stream = await navigator.mediaDevices
          .getUserMedia({ video: { facingMode: "environment" }, audio: true })
          .catch(() =>
            navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }),
          );
        if (stop) return;
        video.current.srcObject = stream;
        video.current.muted = true;
        await video.current.play();
        s.phase = "framing";
        setSt("framing");
        const [{ FilesetResolver, PoseLandmarker }, models] = await Promise.all([
          import("@mediapipe/tasks-vision"),
          engine.models(),
        ]);
        if (stop || !models.models.length) return;
        const files = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
        const pick = models.models.find((m) => m.includes("lite")) || models.models[0];
        const make = (delegate) =>
          PoseLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: engine.modelUrl(pick), delegate },
            runningMode: "VIDEO",
            numPoses: 1,
          });
        lm = await make("GPU").catch(() => make("CPU"));
        const loop = () => {
          if (stop) return;
          const v = video.current;
          if (v?.readyState >= 2) {
            const now = performance.now();
            step(lm.detectForVideo(v, now).landmarks?.[0], now);
          }
          raf = requestAnimationFrame(loop);
        };
        loop();
      } catch (e) {
        if (stop) return;
        setErr(
          e.name === "NotAllowedError"
            ? "Camera blocked. Allow it in Settings, or choose a video."
            : e.name === "NotFoundError"
              ? "No camera found. Choose a video instead."
              : e.message || String(e),
        );
      }
    })();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stopRec(true);
      stream?.getTracks().forEach((t) => t.stop());
      lm?.close?.();
      lock?.release?.();
    };
  }, []);

  const advice = tip && ["framing", "nobody", "ready"].includes(state) ? TIPS[tip] : null;
  const c = { ...(COPY[state] || COPY.framing), ...(advice && { status: advice }) };
  const good = state === "ready" && !advice;
  if (state === "ready" && advice) c.hint = "Or swing anyway. It still records.";
  const pill = good
    ? { background: "oklch(0.8 0.14 155)", color: "#000" }
    : state === "recording" || state === "manual"
      ? { background: "oklch(0.54 0.2 28)", color: "#fff" }
      : { background: "rgba(0,0,0,.7)", color: "#fff" };
  const showGuide = ["framing", "nobody", "ready", "starting"].includes(state);
  const msg = err || error;
  return (
    <div className="d-cam" role="dialog" aria-label="Swing check camera">
      <video ref={video} playsInline muted aria-label="Live camera view from behind the golfer" />
      {(state === "recording" || state === "manual") && (
        <div className="edge" style={{ boxShadow: "inset 0 0 0 6px oklch(0.65 0.2 28)" }} />
      )}
      {showGuide && <div className={`guide ${good ? "ok" : ""}`} aria-hidden="true" />}
      <div className="bar" style={{ top: "calc(var(--top) - 6px)", justifyContent: "space-between" }}>
        <span className="chip">
          {label}
          {step ? ` · ${step}` : ""}
        </span>
        <button className="x" onClick={onClose} aria-label="Pause, back to the session">
          <Icon name="close" />
        </button>
      </div>
      <div className="bar" role="status" aria-live="polite" style={{ top: "calc(var(--top) + 58px)" }}>
        {msg ? (
          <div
            className="pill"
            style={{ background: "rgba(0,0,0,.75)", color: "#fff", maxWidth: 340, textAlign: "center" }}
          >
            {msg}
          </div>
        ) : (
          <div className="pill" style={pill}>
            {(state === "recording" || state === "manual") && (
              <i
                className="rec-dot"
                style={{ width: 12, height: 12, borderRadius: 999, background: "#fff" }}
              />
            )}
            {good && (
              <Icon
                name="checkBold"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              />
            )}
            {(state === "saved" || state === "starting") && (
              <i
                className="an-spin"
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 999,
                  border: "2.5px solid currentColor",
                  borderRightColor: "transparent",
                }}
              />
            )}
            <span>{c.status}</span>
          </div>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files[0];
          e.target.value = "";
          if (f) {
            if (!more.current) setSt("saved");
            cb.current(f);
          }
        }}
      />
      <div className="bar" style={{ bottom: "var(--bottom)", flexDirection: "column", gap: 12 }}>
        {state !== "saved" && extra}
        {state !== "saved" && (
          <div style={{ display: "flex", gap: 8 }}>
            {state === "manual" ? (
              <button
                className="manual"
                style={{ background: "#fff", color: "#000" }}
                onClick={() => api.current.stop?.()}
              >
                Stop
              </button>
            ) : (
              <button className="manual" onClick={() => api.current.manual?.()}>
                Record myself
              </button>
            )}
            <button className="manual" onClick={() => file.current.click()}>
              Choose a video
            </button>
          </div>
        )}
        {(hint || c.hint) && <span className="hint">{state === "saved" ? hint || "" : c.hint}</span>}
      </div>
    </div>
  );
}
