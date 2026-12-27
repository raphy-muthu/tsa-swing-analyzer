import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { api } from "../../api.js";
import { Shim } from "../../kit.jsx";
import {
  VIEWS,
  frameOf,
  holdClub,
  jointTone,
  makeRig,
  makeStage,
  matchFrame,
  poseAt,
  prep,
  retarget,
  timeOf,
} from "../../rig.js";
import { FOCUS } from "./moments.js";
import { SPEEDS, Transport } from "./Transport.jsx";

// The 3D view on the Analysis tab: your swing (3D stick figure from the engine, swing/world.py) against a
// tour pro rebuilt in your body size, with the joints of the picked measurement coloured by how far they
// are from the pro. It shows the fault; it doesn't score it. Scores still come from the 2D measurements.

const TONE = { good: "close", warn: "off", bad: "far off" };
const SHOWN_VIEWS = ["behind", "face", "above"];
const PROS = {}; // pro swings, fetched once each ("" = median pro)
const proDoc = (id) =>
  PROS[id] ? Promise.resolve(PROS[id]) : api.pro3d(id || undefined).then((d) => (PROS[id] = d));

/** swing, from, target, onMoment: as in SwingVideo. metric: the measurement whose joints are coloured. */
export default function Swing3D({ swing, from, metric, target, onMoment }) {
  const pros = swing.match?.pros || [];
  const [you, setYou] = useState(null);
  const [proId, setProId] = useState(pros[0]?.id ?? ""); // closest match first; "" = typical (median) pro
  const [missing, setMissing] = useState([]); // pros with no 3D on this computer
  const [pro, setPro] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    api
      .swing3d(from.session, from.clip)
      .then((d) => alive && setYou(d))
      .catch((e) => alive && setError(e));
    return () => {
      alive = false;
    };
  }, [from.session, from.clip]);
  useEffect(() => {
    let alive = true;
    proDoc(proId)
      .then((d) => alive && setPro(d))
      .catch(() => {
        if (!alive) return;
        if (!proId) return setError((e) => e || new Error("No pro 3D data on this computer"));
        const gone = [...missing, proId];
        setMissing(gone);
        setProId(pros.find((p) => !gone.includes(p.id))?.id ?? "");
      });
    return () => {
      alive = false;
    };
  }, [proId]);
  const sw = useMemo(() => {
    if (!you || !pro) return null;
    const y = prep(you);
    return { you: holdClub(y), pro: holdClub(retarget(prep(pro), y)), key: pro.id };
  }, [you, pro]);
  const have = pros.filter((p) => !missing.includes(p.id));

  if (error)
    return (
      <div className="an-empty" role="status">
        <b>No 3D for this swing</b>
        <span>{error.message}</span>
      </div>
    );
  return (
    <>
      {sw ? (
        <Stage
          key={sw.key}
          sw={sw}
          f={FOCUS[metric] || FOCUS.hip_bend}
          target={target}
          onMoment={onMoment}
          proName={pro.id === "pro" ? "Typical pro" : pro.player}
        />
      ) : (
        <Shim h="min(44vh, 400px)" r={24} />
      )}
      {sw && have.length > 0 && (
        <section className="d-section g8">
          <h3 className="d-eyebrow">COMPARE WITH</h3>
          <div className="d-chips" role="radiogroup" aria-label="Compare with">
            {[
              ...have.map((p) => [p.id, `${p.player}${p.id === pros[0].id ? " · closest" : ""}`]),
              ["", "Typical pro"],
            ].map(([id, l]) => (
              <button
                key={id || "pro"}
                role="radio"
                aria-checked={proId === id}
                className="d-chip choice"
                onClick={() => setProId(id)}
              >
                {l}
              </button>
            ))}
          </div>
        </section>
      )}
      <p className="d-fine" style={{ margin: 0 }}>
        Built from one camera, so depth is an estimate, and so is the club where the camera can't see it. Drag
        to turn it.
      </p>
    </>
  );
}

function Stage({ sw, f, target, onMoment, proName }) {
  const host = useRef(null),
    stageRef = useRef(null),
    rigs = useRef({});
  const clock = useRef({ s: target.s, playing: false, speed: SPEEDS[2][0] });
  const [s, setS] = useState(target.s);
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState("behind");
  const [speed, setSpeed] = useState(2);
  const [show, setShow] = useState({ you: true, pro: true });
  const [tone, setTone] = useState(null);
  const focus = useRef(f); // read every frame, so a new measurement doesn't rebuild the stage
  focus.current = f;
  const moved = useRef(onMoment);
  moved.current = onMoment;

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
      const c = clock.current,
        f = focus.current;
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
      const ends = f.ids.flatMap((j) => [py[j], pp[j]]);
      if (links.geometry.attributes.position?.count !== ends.length) {
        links.geometry.dispose(); // another measurement has more or fewer joints: start a new line set
        links.geometry = new THREE.BufferGeometry();
      }
      links.geometry.setFromPoints(ends);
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
        moved.current(t);
      }
    });
    return () => stage.dispose();
  }, [sw]);

  const seek = (v) => {
    clock.current.s = v;
    clock.current.playing = false;
    setPlaying(false);
    setS(v);
  };
  useEffect(() => seek(target.s), [target]);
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
      <Transport
        playing={playing}
        onToggle={toggle}
        value={s}
        min={0}
        max={3}
        step={0.005}
        onSeek={seek}
        speed={speed}
        onSpeed={nextSpeed}
      />
    </>
  );
}
