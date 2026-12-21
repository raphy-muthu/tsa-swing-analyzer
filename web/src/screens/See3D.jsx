import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { api } from "../api.js";
import { Back, ErrorCard, Screen, Shim } from "../kit.jsx";
import {
  HEAD,
  VIEWS,
  frameOf,
  jointTone,
  makeRig,
  makeStage,
  matchFrame,
  poseAt,
  prep,
  retarget,
  timeOf,
} from "../rig.js";

// "See it in 3D": your swing (3D stick figure from the engine, swing/world.py) against a typical tour pro
// (median of GolfDB pros, tools/reference/build_pro3d.py) rebuilt in your body size. Opens paused at the moment the
// fault is measured, with the joints that measurement is about coloured by how far they are from the pro.
// It shows the fault; it doesn't score it. Scores still come from the 2D measurements.

// swing clock: 0 address, 1 top, 2 impact, 3 finish. Joint ids are right-handed (lefties are mirrored).
const FOCUS = {
  hip_bend: { s: 0, ids: [11, 12, 23, 24], what: "spine" },
  knee_bend: { s: 0, ids: [25, 26], what: "knees" },
  hip_depth: { s: 0, ids: [23, 24], what: "hips" },
  chest_over_toes: { s: 0, ids: [11, 12], what: "chest" },
  hand_reach: { s: 0, ids: [15, 16], what: "hands" },
  hand_height: { s: 0, ids: [15, 16], what: "hands" },
  spine_change_top: { s: 1, ids: [11, 12, 23, 24], what: "spine" },
  trail_elbow_top: { s: 1, ids: [14], what: "trail elbow" },
  trail_knee_change_top: { s: 1, ids: [26], what: "trail knee" },
  early_extension: { s: 2, ids: [23, 24], what: "hips" },
  spine_change_impact: { s: 2, ids: [11, 12, 23, 24], what: "spine" },
  head_rise_impact: { s: 2, ids: [HEAD], what: "head" },
  head_toward_ball_impact: { s: 2, ids: [HEAD], what: "head" },
  club_plane_back: { s: 0.5, ids: [15, 16], what: "hands" },
  club_plane_down: { s: 1.6, ids: [15, 16], what: "hands" },
};
const SPEEDS = [
  [1, "1×"],
  [0.5, "½×"],
  [0.25, "¼×"],
  [0.125, "⅛×"],
];
const TONE = { good: "close", warn: "off", bad: "far off" };
const SHOWN_VIEWS = ["behind", "face", "above"];
const PROS = {}; // pro swings, fetched once each ("" = median pro)
const proDoc = (id) =>
  PROS[id] ? Promise.resolve(PROS[id]) : api.pro3d(id || undefined).then((d) => (PROS[id] = d));

export default function See3D({ session, metric }) {
  const [you, setYou] = useState(null);
  const [sess, setSess] = useState(null);
  const [proId, setProId] = useState(null); // closest match first; "" = typical (median) pro
  const [pro, setPro] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    Promise.all([api.swing3d(session), api.session(session)])
      .then(([y, s]) => {
        setYou(y);
        setSess(s);
        setProId(s.match?.pros?.[0]?.id ?? "");
      })
      .catch(setError);
  }, [session]);
  useEffect(() => {
    if (proId === null) return;
    proDoc(proId)
      .then(setPro)
      .catch(() => (proId ? setProId("") : setError(new Error("No pro 3D data on this computer"))));
  }, [proId]);
  const sw = useMemo(() => {
    if (!you || !pro) return null;
    const y = prep(you);
    return { you: y, pro: retarget(prep(pro), y), key: pro.id };
  }, [you, pro]);
  const f = FOCUS[metric] || FOCUS.hip_bend;
  const m = sess?.score?.metrics?.find((x) => x.key === metric);
  const pros = sess?.match?.pros || [];
  const title = m?.short || (m?.issue ? m.issue[0].toUpperCase() + m.issue.slice(1) : "See it in 3D");

  return (
    <Screen className="top56" style={{ gap: 16 }}>
      <div className="d-head">
        <Back label="Back" />
        <h1 className="d-title" style={{ letterSpacing: "-0.02em", lineHeight: 1.08 }}>
          {sess ? title : "See it in 3D"}
        </h1>
      </div>
      {error ? (
        <ErrorCard error={error} />
      ) : sw ? (
        <Stage key={sw.key} sw={sw} f={f} proName={pro.id === "pro" ? "Typical pro" : pro.player} />
      ) : (
        <Shim h={400} r={24} />
      )}
      {pros.length > 0 && (
        <section className="d-section g8">
          <h3 className="d-eyebrow">COMPARE WITH</h3>
          <div className="d-chips" role="radiogroup" aria-label="Compare with">
            {[
              ...pros.map((p, i) => [p.id, `${p.player}${i === 0 ? " · closest" : ""}`]),
              ["", "Typical pro"],
            ].map(([id, l]) => (
              <button
                key={id || "pro"}
                role="radio"
                aria-checked={proId === id}
                className="d-chip"
                onClick={() => setProId(id)}
                style={{
                  border: 0,
                  cursor: "pointer",
                  color: proId === id ? "var(--bg)" : "var(--ink)",
                  background: proId === id ? "var(--ink)" : "var(--raise2)",
                }}
              >
                {l}
              </button>
            ))}
          </div>
        </section>
      )}
      <p
        style={{
          margin: 0,
          display: "flex",
          alignItems: "center",
          gap: 8,
          fontSize: 13,
          color: "var(--mute)",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            flex: "none",
            width: 18,
            height: 18,
            borderRadius: 999,
            boxShadow: "inset 0 0 0 1.5px currentColor",
            display: "grid",
            placeItems: "center",
            fontSize: 13,
            fontWeight: 800,
          }}
        >
          i
        </span>
        Built from one camera, so depth is an estimate. Drag to turn it.
      </p>
    </Screen>
  );
}

function Stage({ sw, f, proName }) {
  const host = useRef(null),
    stageRef = useRef(null),
    rigs = useRef({});
  const clock = useRef({ s: f.s, playing: false, speed: 1 });
  const [s, setS] = useState(f.s);
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState("behind");
  const [speed, setSpeed] = useState(0);
  const [show, setShow] = useState({ you: true, pro: true });
  const [tone, setTone] = useState(null);

  useEffect(() => {
    const stage = makeStage(host.current);
    stageRef.current = stage;
    const pro = makeRig(stage.scene, { ghost: true, color: 0x6ee7a8 });
    const you = makeRig(stage.scene);
    rigs.current = { you, pro };
    const links = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xf4c542 }),
    );
    stage.scene.add(links);
    stage.setView("behind");
    let shown = -1,
      lastTone = null;
    stage.onFrame((dt) => {
      const c = clock.current;
      if (c.playing) {
        // real time x speed, short hold on the finish
        c.s =
          c.s >= 3.4
            ? 0
            : c.s >= 3
              ? c.s + dt * 0.5
              : timeOf(sw.you, frameOf(sw.you, c.s) + dt * sw.you.fps * c.speed);
        if (c.s >= 2.999 && c.s < 3) c.s = 3.0001;
      }
      const t = Math.min(3, c.s);
      const py = poseAt(sw.you, frameOf(sw.you, t)),
        pp = poseAt(sw.pro, matchFrame(sw.you, sw.pro, t));
      you.pose(py);
      pro.pose(pp);
      const tones = Object.fromEntries(f.ids.map((j) => [j, jointTone(py[j].distanceTo(pp[j]))]));
      you.heat(tones);
      links.geometry.setFromPoints(f.ids.flatMap((j) => [py[j], pp[j]]));
      links.visible = you.group.visible && pro.group.visible;
      const worst = Object.values(tones).includes("bad")
        ? "bad"
        : Object.values(tones).includes("warn")
          ? "warn"
          : "good";
      if (worst !== lastTone) {
        lastTone = worst;
        setTone(worst);
      }
      const q = Math.round(t * 100);
      if (q !== shown) {
        shown = q;
        setS(t);
      }
    });
    return () => stage.dispose();
  }, [sw, f]);

  const seek = (v) => {
    clock.current.s = v;
    clock.current.playing = false;
    setPlaying(false);
    setS(v);
  };
  const toggle = () => {
    const c = clock.current;
    if (c.s >= 3) c.s = 0;
    c.playing = !c.playing;
    setPlaying(c.playing);
  };
  const pickView = (k) => {
    setView(k);
    stageRef.current?.setView(k);
  };
  const flip = (k) => {
    const v = !show[k];
    setShow({ ...show, [k]: v });
    rigs.current[k]?.visible(v);
  };
  const nextSpeed = () => {
    const n = (speed + 1) % SPEEDS.length;
    setSpeed(n);
    clock.current.speed = SPEEDS[n][0];
  };
  const what = f.what[0].toUpperCase() + f.what.slice(1);
  return (
    <>
      <div className="d-stage" ref={host}>
        <div className="chips" role="group" aria-label="Show">
          <button
            aria-pressed={show.you}
            onClick={() => flip("you")}
            style={{ boxShadow: `inset 0 0 0 1.5px ${show.you ? "#d9dde2" : "rgba(255,255,255,.25)"}` }}
          >
            <i style={{ background: "#d9dde2" }} />
            You
          </button>
          <button
            aria-pressed={show.pro}
            onClick={() => flip("pro")}
            style={{ boxShadow: `inset 0 0 0 1.5px ${show.pro ? "#6ee7a8" : "rgba(255,255,255,.25)"}` }}
          >
            <i style={{ background: "#6ee7a8" }} />
            {proName}
          </button>
        </div>
        {tone && show.you && show.pro && (
          <span
            className="heat"
            style={{ color: { good: "#6ee7a8", warn: "#f5b14a", bad: "#ff8a7a" }[tone] }}
          >
            {what}: {TONE[tone]}
          </span>
        )}
      </div>
      <div className="d-cams" role="radiogroup" aria-label="Camera">
        {SHOWN_VIEWS.map((k) => (
          <button key={k} role="radio" aria-checked={view === k} onClick={() => pickView(k)}>
            {VIEWS[k].label}
          </button>
        ))}
      </div>
      <div className="d-transport">
        <button className="play" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {playing ? (
              <>
                <rect x="6" y="4.5" width="4" height="15" rx="1" />
                <rect x="14" y="4.5" width="4" height="15" rx="1" />
              </>
            ) : (
              <path d="M7 4.5v15l12.5-7.5z" />
            )}
          </svg>
        </button>
        <input
          className="s3-range"
          type="range"
          min={0}
          max={3}
          step={0.005}
          value={s}
          onChange={(e) => seek(+e.target.value)}
          aria-label="Swing position"
        />
        <button className="speed" onClick={nextSpeed} aria-label="Playback speed, tap to change">
          {SPEEDS[speed][1]}
        </button>
      </div>
    </>
  );
}
