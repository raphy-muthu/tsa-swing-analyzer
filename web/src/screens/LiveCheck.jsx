// Live "hold and check": the phone watches you hold a position and scores ONE measurement.
//   setup measurements: set up and hold still -> scored.
//   top measurements:   set up, hold (captures address), turn to the top and hold -> scored.
//   impact measurements: set up, hold, swing slowly back and down to impact and hold -> scored.
// Feedback fades as reps add up (every rep for 5, then every 2nd, then every 4th), because
// practice with less feedback tends to stick better. Every rep is still counted.
import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { ScoreMark, tier } from "../ui.jsx";
import { handsMoved, isLefty, measure, movement, toPixels, urgency } from "../livemetrics.js";

const STILL_MS = 700; // must hold this long to count as a held position
const STILL_MOVE = 0.012; // torso lengths per frame: below this = still
const PHASE_OF = (k) =>
  k.endsWith("_top") ? "top" : k.endsWith("_impact") || k === "early_extension" ? "impact" : "setup";
const BONES = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

export const showFeedback = (rep) => rep <= 5 || (rep <= 10 && rep % 2 === 0) || rep % 4 === 0;

/** The live camera check. metric: the one measurement it scores; onClose: leaves the camera. */
export default function LiveCheck({ metric, onClose }) {
  const video = useRef(null),
    canvas = useRef(null);
  const [status, setStatus] = useState("Starting the camera…");
  const [err, setErr] = useState(null);
  const [label, setLabel] = useState("");
  const [reps, setReps] = useState([]); // [{value, urgency, shown}]
  const [last, setLast] = useState(null);
  const [fps, setFps] = useState(0);
  const phase = PHASE_OF(metric);

  useEffect(() => {
    let stop = false,
      stream,
      lm,
      still,
      raf;
    const st = {
      mode: "address",
      A: null,
      prev: null,
      stillSince: 0,
      away: false,
      lefty: null,
      rep: 0,
      frames: 0,
      t0: performance.now(),
    };

    (async () => {
      try {
        const [{ FilesetResolver, PoseLandmarker }, ranges, models, labels] = await Promise.all([
          import("@mediapipe/tasks-vision"),
          api.ranges(),
          api.models(),
          api.overview().then((o) => Object.fromEntries(o.metrics.map((m) => [m.key, m.label]))),
        ]);
        if (stop) return;
        setLabel(labels[metric] || metric);
        if (!models.models.length)
          throw new Error(
            "No pose model on the computer running Swing Analyzer. Run bash app.sh again: it downloads the pose models.",
          );
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            "The camera needs a secure connection. On your phone, open the https:// address that the Terminal printed.",
          );
        }
        // No size request: asking for a resolution the camera doesn't natively have can squash
        // the image, which distorts every angle. Use the camera's own shape.
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (stop) return;
        video.current.srcObject = stream;
        await video.current.play();
        setStatus("Loading the swing tracker…");
        const files = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
        // Two trackers: VIDEO mode follows you frame to frame (skeleton, "holding still");
        // IMAGE mode re-detects the held frame from scratch for the actual measurement, so it
        // can't be thrown off by fast motion or a slow frame rate between positions.
        const make = (delegate, runningMode) =>
          PoseLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: api.modelUrl(models.models[0]), delegate },
            runningMode,
            numPoses: 1,
          });
        lm = await make("GPU", "VIDEO").catch(() => make("CPU", "VIDEO"));
        still = await make("GPU", "IMAGE").catch(() => make("CPU", "IMAGE"));
        if (stop) return;
        setStatus(
          phase === "setup" ? "Set up to the ball and hold still." : "Set up to the ball and hold still.",
        );

        const loop = () => {
          if (stop) return;
          const v = video.current;
          if (v.readyState >= 2) {
            const now = performance.now();
            const res = lm.detectForVideo(v, now);
            st.frames++;
            if (now - st.t0 > 1000) {
              setFps(Math.round((st.frames * 1000) / (now - st.t0)));
              st.frames = 0;
              st.t0 = now;
            }
            draw(res.landmarks?.[0], v);
            if (res.landmarks?.[0]) step(res.landmarks[0], v.videoWidth, v.videoHeight, now, ranges[metric]);
          }
          raf = requestAnimationFrame(loop);
        };
        loop();
      } catch (e) {
        setErr(
          e.name === "NotAllowedError"
            ? "Camera access was blocked. Allow the camera for this site in Settings, then try again."
            : e.message,
        );
      }
    })();

    function step(lms, w, h, now, range) {
      if (st.lefty === null) st.lefty = isLefty(lms);
      const p = toPixels(lms, w, h, st.lefty);
      const moved = st.prev ? movement(st.prev, p) : 1;
      st.prev = p;
      if (moved > STILL_MOVE) {
        st.stillSince = now;
      }
      const held = now - st.stillSince > STILL_MS;

      if (st.mode === "address") {
        if (held) {
          st.A = fresh(w, h) || p;
          if (phase === "setup") {
            record(measure(metric, st.A, st.A), range);
            st.mode = "reset";
            setStatus("Step away, then set up again.");
          } else {
            st.mode = "move";
            st.away = false;
            setStatus(
              phase === "top"
                ? "Got it. Turn slowly to the top and hold."
                : "Got it. Swing slowly back, then down to impact, and hold.",
            );
          }
          st.stillSince = now;
        }
      } else if (st.mode === "move") {
        const d = handsMoved(st.A, p);
        if (d > 0.8) st.away = true;
        const there = phase === "top" ? d > 0.6 : st.away && d < 0.6;
        if (held && there) {
          record(measure(metric, st.A, fresh(w, h) || p), range);
          st.mode = "reset";
          setStatus("Back to your setup for the next rep.");
          st.stillSince = now;
        }
      } else if (st.mode === "reset") {
        // wait for clear movement, then start a new rep from a fresh address
        if (moved > STILL_MOVE * 3 || (st.A && handsMoved(st.A, p) > 1.2)) {
          st.mode = "address";
          st.stillSince = now;
          setStatus("Set up to the ball and hold still.");
        }
      }
    }

    function fresh(w, h) {
      const r = still.detect(video.current);
      return r.landmarks?.[0] ? toPixels(r.landmarks[0], w, h, st.lefty) : null;
    }

    function record(value, range) {
      st.rep += 1;
      const u = urgency(value, range);
      console.info("live-rep", JSON.stringify({ metric, value, u })); // read by the automated test
      const shown = showFeedback(st.rep);
      setReps((r) => [...r, { value, urgency: u, shown }]);
      setLast({ rep: st.rep, value, urgency: u, shown });
      if (navigator.vibrate) navigator.vibrate(shown && u <= 3 ? [40, 60, 40] : 60);
    }

    function draw(lms, v) {
      const c = canvas.current;
      if (!c) return;
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      const g = c.getContext("2d");
      g.clearRect(0, 0, c.width, c.height);
      if (!lms) return;
      g.strokeStyle = "rgba(255,255,255,.85)";
      g.lineWidth = Math.max(2, c.width / 300);
      g.lineCap = "round";
      for (const [a, b] of BONES) {
        g.beginPath();
        g.moveTo(lms[a].x * c.width, lms[a].y * c.height);
        g.lineTo(lms[b].x * c.width, lms[b].y * c.height);
        g.stroke();
      }
    }

    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      lm?.close();
      still?.close();
    };
  }, [metric, phase]);

  const inRange = reps.filter((r) => r.urgency <= 3).length;
  return (
    <div className="overlay live" role="dialog" aria-modal="true" aria-label="Live check">
      <header className="run-head">
        <button className="icon-btn" onClick={onClose} aria-label="Close live check">
          ✕
        </button>
        <h1 className="nav-title">{label || "Live check"}</h1>
        <span className="muted run-count">{fps ? `${fps} fps` : ""}</span>
      </header>
      <div className="live-view">
        <video ref={video} playsInline muted />
        <canvas ref={canvas} aria-hidden="true" />
        {last && (
          <div className={`live-badge ${last.shown ? `ring-${tier(last.urgency)}` : ""}`} aria-live="polite">
            {last.shown ? (
              <>
                <ScoreMark score={last.urgency} size={56} />
                <span>{last.urgency <= 3 ? "In the pro range" : "Not yet"}</span>
              </>
            ) : (
              <span>Rep {last.rep} logged</span>
            )}
          </div>
        )}
      </div>
      {err ? (
        <p className="error-note" role="alert">
          {err}
        </p>
      ) : (
        <p className="live-status" aria-live="polite">
          {status}
        </p>
      )}
      <div className="live-reps">
        <span>
          {reps.length} {reps.length === 1 ? "rep" : "reps"}
        </span>
        <span>{reps.length ? `${inRange} in the pro range` : "Phone behind you, on the target line"}</span>
      </div>
      <footer className="run-foot">
        <button className="btn primary grow" onClick={onClose}>
          Done
        </button>
      </footer>
    </div>
  );
}
