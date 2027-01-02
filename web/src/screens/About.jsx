// The landing page (#/about): what the app does, for someone who has never seen it. A new browser that opens
// the bare address starts here; "Open the app" goes on to the Progress tab and its tour. The pictures are
// drawn from the app's own data: the average tour swing, the score badges and a real session plan.
import { useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import { useDemos } from "../demo.js";
import { focusFor, build } from "../engine/range.js";
import { RANGES } from "../engine/practice.js";
import { score } from "../engine/scoring.js";
import { BONES } from "../framing.js";
import { Badge } from "../kit.jsx";
import { FilmDiagram } from "./Progress.jsx";

// The pro swing is 181 frames: setup 0, top 60, impact 120, finish 180. Slowed down, but with the real rhythm:
// the backswing takes three times as long as the downswing.
const TOP = 60;
const PARTS = [
  [600, 0, 0], // [ms, from frame, to frame]
  [1500, 0, 60],
  [500, 60, 120],
  [800, 120, 180],
  [1400, 180, 180],
];
const LOOP_MS = PARTS.reduce((t, [ms]) => t + ms, 0);
function frameAt(ms) {
  for (const [length, from, to] of PARTS) {
    if (ms < length) return Math.round(from + ((to - from) * ms) / length);
    ms -= length;
  }
  return 180;
}
const TURN = (20 * Math.PI) / 180; // a little round from straight behind, so the arms and legs don't overlap
const flat = (x, y, z) => [x * Math.cos(TURN) + z * Math.sin(TURN), y];
const SOURCE = "https://github.com/raphy-muthu/tsa-swing-analyzer";

/** The landing page (#/about): what the app does, for someone who has never seen it. */
export default function About() {
  const demos = useDemos();
  const [local, setLocal] = useState(false); // the engine runs in this page, so nothing is uploaded
  useEffect(() => {
    api.engine().then((e) => setLocal(e === "browser"));
  }, []);
  return (
    <div className="ab">
      <header className="ab-hero">
        <div className="ab-say">
          <p className="ab-name">Swing Analyzer</p>
          <h1>Find the one thing to fix in your golf swing.</h1>
          <p>
            Film a swing from behind. The app compares 13 body positions with 193 tour swings, picks your
            biggest fault, and coaches you through a bucket of balls to fix it.
          </p>
          <div className="ab-go">
            <a className="d-btn" href="#/">
              Open the app
            </a>
            {demos.length > 0 && (
              <a className="ab-second" href="#/demo">
                Try a demo swing
              </a>
            )}
          </div>
        </div>
        <TourSwing />
      </header>

      <main>
        <section className="ab-row">
          <div>
            <h2>Lean your phone on your bag</h2>
            <p>
              Film one or two swings from behind your hands. The live camera tells you how to move the phone
              until the view is right, then records on its own when you swing.
            </p>
          </div>
          <div className="ab-pic night">
            <FilmDiagram w={300} h={219} />
          </div>
        </section>

        <section className="ab-row">
          <div>
            <h2>See how you compare with the pros</h2>
            <p>
              Every position gets a score from 1 to 10. Low is good. You see your swing next to a typical pro,
              what is different, and why it matters. Each result also says how sure the app is.
            </p>
          </div>
          <ul className="ab-pic ab-scale">
            {[
              [2, "Like the pros"],
              [5, "Worth a look"],
              [8, "Start here"],
            ].map(([n, t]) => (
              <li key={n}>
                <Badge n={n} size={52} />
                {t}
              </li>
            ))}
          </ul>
        </section>

        <section className="ab-row">
          <div>
            <h2>Practice it, then check it</h2>
            <p>
              Your bucket becomes a session: slow drills first, then full swings. In the middle you film one
              more swing. If the fault is fixed, you move on to targets. If not, you get more drills.
            </p>
          </div>
          <Bucket />
        </section>

        <section className="ab-end">
          <h2>What you need</h2>
          <p>
            A club, some balls and a phone. No sensors and no account.
            {local && " Your video is read in this browser and is never uploaded."}
          </p>
          <p>
            One camera can&apos;t see everything, and the tour swings are all drivers. Treat the scores as a
            guide to what to practice, not a verdict from a coach.
          </p>
          <a className="d-btn" href="#/">
            Open the app
          </a>
        </section>
      </main>
      <footer className="ab-foot">
        <span>Made for TSA Software Development</span>
        <a href={SOURCE}>Source code</a>
      </footer>
    </div>
  );
}

/** The average tour swing, club and all, on a loop: seen from almost behind, like the app's camera. */
function TourSwing() {
  const [doc, setDoc] = useState(null);
  const [at, setAt] = useState(TOP); // the frame shown, 0 to 180
  useEffect(() => {
    let raf,
      alive = true;
    import("../engine/pro-3d.json", { with: { type: "json" } }).then((m) => {
      if (!alive) return;
      setDoc(m.default);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const t0 = performance.now();
      const step = (now) => {
        setAt(frameAt((now - t0) % LOOP_MS));
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);
  const heads = useMemo(() => doc && doc.club.map((c) => flat(c[3], -c[4], -c[5])), [doc]);
  if (!doc) return <figure className="ab-swing" />;
  const joints = Array.from({ length: 33 }, (_, k) => flat(...doc.frames[at].slice(k * 3, k * 3 + 3)));
  const [gx, gy, gz, hx, hy, hz] = doc.club[at];
  const path = (pts) => pts.map((q) => q.map((v) => v.toFixed(3)).join(",")).join(" ");
  const head = [(joints[7][0] + joints[8][0]) / 2, (joints[7][1] + joints[8][1]) / 2];
  return (
    <figure className="ab-swing">
      <svg
        viewBox="-1.5 -1.72 3 2.72"
        role="img"
        aria-label="Stick figure of the average tour pro swinging a driver, seen from behind"
      >
        <polyline className="path" points={path(heads)} />
        <polyline className="path now" points={path(heads.slice(0, at + 1))} />
        {BONES.map(([a, b]) => (
          <Line key={`${a}-${b}`} a={joints[a]} b={joints[b]} />
        ))}
        <circle cx={head[0]} cy={head[1]} r="0.1" />
        <Line className="club" a={flat(gx, -gy, -gz)} b={flat(hx, -hy, -hz)} />
      </svg>
      <figcaption>The average of 193 tour swings</figcaption>
    </figure>
  );
}

const Line = ({ a, b, className }) => <line className={className} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;

// A real plan from the engine: 70 balls for early extension (the hips move toward the ball).
const SAMPLE = (() => {
  const median = Object.fromEntries(Object.entries(RANGES).map(([k, r]) => [k, r.p50]));
  const r = RANGES.early_extension;
  const swing = score({ ...median, early_extension: r.p97_5 + (r.p85 - r.p15) / 4 }, RANGES);
  return build(focusFor(swing, "early_extension", "early_extension")[0], "medium", null);
})();
const KINDS = {
  warmup: "Warm-up",
  hold: "Hold",
  drill: "Drill",
  feel: "Feel",
  check: "Swing check",
  random: "New targets",
  game: "Holes",
};

function Bucket() {
  const blocks = SAMPLE.blocks.filter((b) => b.balls > 0);
  return (
    <figure className="ab-pic ab-bucket">
      <figcaption>A 70-ball bucket</figcaption>
      <ol>
        {blocks.map((b) => (
          <li key={b.id ?? b.kind} className={b.kind}>
            <i style={{ width: `${Math.max(3, (b.balls / 25) * 100)}%` }} />
            <span>{KINDS[b.kind] || b.title}</span>
            <b>{b.balls}</b>
          </li>
        ))}
      </ol>
    </figure>
  );
}
