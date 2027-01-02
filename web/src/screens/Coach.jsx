// The two pages behind the coach links. Coach (#/coach?d=...): what a coach sees, with a drill and a note to
// send back. Assign (#/assign?d=...): the coach's answer, on the golfer's phone. Both read everything from
// the link, so a coach needs no account and no app.
import { useMemo, useState } from "react";
import { api } from "../api.js";
import { go } from "../App.jsx";
import { decodeAssignment, decodeSwing, encodeAssignment, linkFor, NOTE_MAX, PHASES } from "../coachlink.js";
import * as P from "../engine/practice.js";
import { METRICS } from "../engine/scoring.js";
import { Badge, ErrorCard, Screen, SkeletonList, shortDate, useLoad } from "../kit.jsx";
import { Mascot } from "../Mascot.jsx";
import { figures } from "../sticks.js";
import { CoachNote } from "./range/CoachPick.jsx";
import { SendLink } from "./Share.jsx";

const PHASE_NAMES = { setup: "Setup", top: "Top", impact: "Impact" };
const phaseOf = (key) => METRICS[key][1];
const say = (m) => (m.urgency > 3 && P.headlineFor(m.key, m.side)) || "Like the pros";

/** The golfer's stick figure over a typical pro's. phase: "setup", "top" or "impact". */
export function Sticks({ swing, phase, w = 340, h = 360 }) {
  const f = figures(swing, P.PRO_POSE, phase, w, h);
  if (!f) return <p className="d-sub">The body wasn't clear enough to draw here.</p>;
  const body = (b, color, width) => (
    <g stroke={color} fill={color} strokeWidth={width} strokeLinecap="round">
      {b.lines.map(([p, q], i) => (
        <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />
      ))}
      <circle cx={b.head.x} cy={b.head.y} r={b.head.r} stroke="none" />
    </g>
  );
  return (
    <div className="d-card" style={{ padding: 12 }}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        style={{ display: "block", width: "100%" }}
        role="img"
        aria-label={`Stick figure at ${PHASE_NAMES[phase].toLowerCase()}, over a typical pro`}
      >
        {body(f.pro, "oklch(0.78 0.12 155)", 5)}
        {body(f.you, "var(--ink)", 5)}
      </svg>
      <p className="d-fine" style={{ display: "flex", gap: 16, justifyContent: "center" }}>
        <span>
          <i className="d-key" style={{ background: "var(--ink)" }} /> Golfer
        </span>
        <span>
          <i className="d-key" style={{ background: "oklch(0.78 0.12 155)" }} /> Typical pro
        </span>
      </p>
    </div>
  );
}

function BadLink({ error }) {
  return (
    <Screen className="narrow">
      <Mascot pose="oops" size={110} />
      <h1 className="d-title">This link doesn't work</h1>
      <p className="d-body">{error.message}</p>
      <a className="d-btn" href="#/">
        Open the app
      </a>
    </Screen>
  );
}

const Loading = () => (
  <Screen rise={false}>
    <SkeletonList />
  </Screen>
);

/** What a coach sees when they open the golfer's link. data: the d= part of the address. */
export function Coach({ data }) {
  const r = useLoad(() => decodeSwing(data), [data]);
  if (r.error) return <BadLink error={r.error} />;
  return r.data ? <Review swing={r.data} /> : <Loading />;
}

function Review({ swing }) {
  const ranked = useMemo(
    () =>
      [...swing.metrics].sort(
        (a, b) => (b.key === swing.fixFirst) - (a.key === swing.fixFirst) || b.urgency - a.urgency,
      ),
    [swing],
  );
  const [metric, setMetric] = useState(ranked[0].key);
  const [phase, setPhase] = useState(phaseOf(ranked[0].key));
  const [pick, setPick] = useState(null); // "rung:drill"
  const [note, setNote] = useState("");
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(null);

  const m = swing.metrics.find((x) => x.key === metric);
  const family = P.FAMILY_OF[metric];
  const drills = useMemo(() => {
    const lad = P.ladder(family, metric, m.urgency > 3 ? m.side : 0);
    return Object.entries(lad).flatMap(([rung, ds]) => ds.map((d) => ({ rung: Number(rung), d })));
  }, [family, metric, m]);
  const start = drills.find((x) => x.rung === P.startRung(m.urgency)) || drills[0];
  const chosen = pick || `${start.rung}:${start.d.id}`;
  const forget = () => setUrl(null); // the link is out of date after any change

  const answer = async () => {
    setError(null);
    const [rung, drill] = [Number(chosen.split(":")[0]), chosen.slice(chosen.indexOf(":") + 1)];
    try {
      const d = await encodeAssignment({ metric, drill, rung, note: note.trim(), date: swing.date });
      setUrl(linkFor("assign", d));
    } catch (e) {
      setError(e);
    }
  };
  return (
    <Screen className="narrow top56">
      <div className="d-head">
        <span className="d-eyebrow">A GOLFER ASKED FOR YOUR HELP</span>
        <h1 className="d-title">Swing from {shortDate(swing.date)}</h1>
        <span className="d-sub">Look at the swing, pick one drill, and send it back.</span>
      </div>
      <div className="d-cams" role="radiogroup" aria-label="Swing position">
        {PHASES.map((p) => (
          <button key={p} role="radio" aria-checked={p === phase} onClick={() => setPhase(p)}>
            {PHASE_NAMES[p]}
          </button>
        ))}
      </div>
      <Sticks swing={swing} phase={phase} />
      {(swing.drills.length > 0 || swing.check) && (
        <section className="d-card d-section g8" style={{ padding: 18 }}>
          <h2 className="d-eyebrow">WHAT THEY DID</h2>
          {swing.drills.length > 0 && (
            <p className="d-body">Drills: {swing.drills.map((id) => P.drillById(id).name).join(", ")}</p>
          )}
          {swing.check && (
            <p className="d-body">
              Swing check, {METRICS[swing.check.metric][0].toLowerCase()}: {swing.check.start} →{" "}
              {swing.check.now}
              {swing.check.passed ? ", passed" : ", not yet"}
            </p>
          )}
        </section>
      )}
      <section className="d-section g8">
        <h2 className="d-h24">What should they work on?</h2>
        <p className="d-fine">1 is like tour players, 10 is far off. The app picked the first one.</p>
        <div className="d-list" role="radiogroup" aria-label="What to work on">
          {ranked.map((x) => (
            <div key={x.key} className={`an-num ${x.key === metric ? "on" : ""}`}>
              <button
                role="radio"
                aria-checked={x.key === metric}
                onClick={() => {
                  setMetric(x.key);
                  setPhase(phaseOf(x.key));
                  setPick(null);
                  forget();
                }}
              >
                <span className="txt">
                  <b>{METRICS[x.key][0]}</b>
                  <span>{say(x)}</span>
                </span>
                <Badge n={x.urgency} size={36} />
              </button>
            </div>
          ))}
        </div>
      </section>
      <section className="d-section g8">
        <h2 className="d-h24">Pick a drill</h2>
        <div className="d-list" role="radiogroup" aria-label="Drill">
          {drills.map(({ rung, d }) => {
            const id = `${rung}:${d.id}`;
            return (
              <div key={id} className={`an-num ${id === chosen ? "on" : ""}`}>
                <button
                  role="radio"
                  aria-checked={id === chosen}
                  onClick={() => {
                    setPick(id);
                    forget();
                  }}
                >
                  <span className="txt">
                    <b>{d.name}</b>
                    <span>
                      {P.RUNGS[rung]} · {d.cue}
                    </span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </section>
      <label className="d-section g8">
        <b className="d-h24">Add a note</b>
        <textarea
          className="d-note"
          rows="4"
          maxLength={NOTE_MAX}
          value={note}
          placeholder="One thing to feel or watch for"
          onChange={(e) => {
            setNote(e.target.value);
            forget();
          }}
        />
        <span className="d-fine">{NOTE_MAX - note.length} characters left</span>
      </label>
      {error && <ErrorCard error={error} />}
      {url ? (
        <SendLink url={url} label="Send it back" />
      ) : (
        <button className="d-btn" onClick={answer}>
          Make my answer
        </button>
      )}
      <p className="d-fine">Your answer is a link too. Anyone who gets it can read your note.</p>
    </Screen>
  );
}

/** The coach's answer, opened by the golfer. data: the d= part of the address. */
export function Assign({ data }) {
  const r = useLoad(() => decodeAssignment(data), [data]);
  const [error, setError] = useState(null);
  if (r.error) return <BadLink error={r.error} />;
  if (!r.data) return <Loading />;
  return (
    <Screen
      className="narrow"
      pinned={
        <div className="d-section g8">
          <button className="d-btn" onClick={() => api.setCoach(r.data).then(() => go("range"), setError)}>
            Use it in my next session
          </button>
          <a className="d-link" href="#/">
            Not now
          </a>
        </div>
      }
    >
      <Mascot pose="coach" size={110} say="Your coach sent you something to work on." />
      <CoachNote a={r.data} title="YOUR COACH ASSIGNED" />
      <p className="d-fine">Open this on the phone and browser you practice with.</p>
      {error && <ErrorCard error={error} />}
    </Screen>
  );
}
