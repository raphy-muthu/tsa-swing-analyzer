// Analysis tab (#/analysis[/<session>[/<clip>]]): see your swing next to a typical pro, as video or in
// 3D, with what is different, why it matters, and every measurement below it. Tapping a number (or Setup / Top / Impact) moves the replay to that moment.
import { useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { drillsHref } from "../ui.jsx";
import { Badge, Confidence, ErrorCard, Screen, SkeletonList, shortDate, useLoad } from "../kit.jsx";
import { Icon } from "../icons.jsx";
import { Mascot } from "../Mascot.jsx";
import { MOMENTS, gapText, momentOf, showRange, showValue } from "./analysis/moments.js";
import SwingVideo from "./analysis/SwingVideo.jsx";
import { DemoLink } from "./Progress.jsx";
import { TempoCard } from "./Tempo.jsx";
import { SideBySide } from "../photo.jsx";
import { later } from "../Later.jsx";

// three.js is big and only the 3D view needs it.
const Swing3D = later(() => import("./analysis/Swing3D.jsx"), "default", {
  waiting: (
    <div className="an-empty" role="status">
      <b>Opening 3D…</b>
    </div>
  ),
  wholeScreen: false,
});

const LIST_TITLE = { setup: "AT SETUP", top: "AT THE TOP", impact: "AT IMPACT" };
const VIEWS = [
  ["compare", "Compare"],
  ["video", "Video"],
  ["3d", "3D"],
];
const rank = (m) => m.rank_urgency ?? m.urgency;
const plainLabel = (m) => m.label.replace(/ (at|at the) (impact|top|setup)$/i, "");
const worstOf = (rows) => rows.reduce((a, m) => (!a || rank(m) > rank(a) ? m : a), null);
const hrefOf = (w) => `#/analysis/${encodeURIComponent(w.session)}/${encodeURIComponent(w.clip)}`;

/** The swing to open: the asked one, else the session's typical swing, else the newest. {} = none yet. */
async function loadSwing(session, clip) {
  const { swings } = await api.swings();
  if (!session) {
    if (!swings.length) return {};
    session = swings[0].session;
  }
  if (!clip) {
    const s = await api.session(session).catch((e) => {
      if (swings.some((w) => w.session === session)) return null; // only the swing's own result was kept
      throw e;
    });
    clip =
      s?.representative ||
      s?.swings.find((w) => !w.error)?.clip ||
      swings.find((w) => w.session === session)?.clip;
  }
  let from = { session, clip };
  let swing = await api.swing(session, clip);
  // A session built from an earlier swing holds a copy; the video and 3D are with the original.
  if (swing.reused_from) {
    const origin = await api.swing(swing.reused_from.session, swing.reused_from.clip).catch(() => null);
    if (origin) {
      from = { session: swing.reused_from.session, clip: swing.reused_from.clip };
      swing = origin;
    }
  }
  return { swing, from, swings };
}

/** The Analysis tab. Every part is optional: with no session it opens the newest swing. */
export default function Analysis({ session, clip, metric, view }) {
  const r = useLoad(() => loadSwing(session, clip), [session, clip]);
  if (r.error || r.data === null) {
    return (
      <Screen className="narrow" rise={false}>
        <h1 className="d-title">Analysis</h1>
        {r.error ? <ErrorCard error={r.error} onRetry={r.reload} /> : <SkeletonList />}
      </Screen>
    );
  }
  if (!r.data.swing) return <NoSwings />;
  return <Swing {...r.data} metric0={metric} view0={view} />;
}

function NoSwings() {
  return (
    <Screen className="narrow">
      <h1 className="d-title">Analysis</h1>
      <section className="d-card an-none">
        <Mascot pose="sleep" size={110} />
        <h2 className="d-h24">No swings yet</h2>
        <p className="d-body">Add a swing, then replay it here with your numbers.</p>
        <a className="d-btn h52" style={{ alignSelf: "stretch" }} href="#/add">
          Add my first swing
        </a>
        <DemoLink />
      </section>
    </Screen>
  );
}

function Swing({ swing, from, swings, metric0, view0 }) {
  const all = swing.score.metrics;
  const first = all.find((m) => m.key === metric0) || worstOf(all);
  const [metric, setMetric] = useState(first.key);
  const [view, setView] = useState(VIEWS.some(([k]) => k === view0) ? view0 : "compare");
  const [target, setTarget] = useState({ s: momentOf(swing, first.key), n: 0 });
  const at = useRef(target.s); // where the replay is now, so the other view opens at the same place
  const top = useRef(null);
  const shown = all.find((m) => m.key === metric);
  const phase = shown.phase;
  const rows = useMemo(() => all.filter((m) => m.phase === phase), [all, phase]);

  const go = (s) => {
    at.current = s;
    setTarget((t) => ({ s, n: t.n + 1 }));
  };
  const pickMetric = (key) => {
    setMetric(key);
    go(momentOf(swing, key));
    top.current?.scrollTo({ top: 0, behavior: "smooth" });
  };
  const pickMoment = (m) => {
    if (m.phase !== phase) setMetric(worstOf(all.filter((x) => x.phase === m.phase)).key);
    go(m.s);
  };
  const pickView = (v) => {
    if (v === view) return;
    setTarget((t) => ({ s: at.current, n: t.n + 1 }));
    setView(v);
  };
  const shared = { swing, from, target, onMoment: (s) => (at.current = s) };
  const here = `${from.session}/${from.clip}`;
  const known = swings.some((w) => `${w.session}/${w.clip}` === here);

  return (
    <Screen className="narrow" rise={false} scrollRef={top}>
      <div className="d-titlerow">
        <h1 className="d-title">Analysis</h1>
        <div className="an-tools">
          {known && swings.length > 1 ? (
            <select
              className="an-pick"
              aria-label="Swing"
              value={here}
              onChange={(e) => {
                const w = swings.find((x) => `${x.session}/${x.clip}` === e.target.value);
                window.location.hash = hrefOf(w);
              }}
            >
              {swings.map((w) => (
                <option key={`${w.session}/${w.clip}`} value={`${w.session}/${w.clip}`}>
                  {swingName(w, swings)}
                </option>
              ))}
            </select>
          ) : (
            <span className="d-sub">{shortDate(from.session)}</span>
          )}
          <a className="an-add" href="#/add" aria-label="Add a swing">
            <Icon name="plus" width="20" height="20" strokeWidth="2.6" aria-hidden="true" />
          </a>
        </div>
      </div>
      <div className="d-cams" role="radiogroup" aria-label="View">
        {VIEWS.map(([k, l]) => (
          <button key={k} role="radio" aria-checked={view === k} onClick={() => pickView(k)}>
            {l}
          </button>
        ))}
      </div>
      {view === "compare" ? (
        <SideBySide data={{ ...swing, name: from.session }} m={shown} />
      ) : view === "3d" ? (
        <Swing3D {...shared} metric={metric} />
      ) : swing.has_video ? (
        <SwingVideo {...shared} />
      ) : (
        <div className="an-empty" role="status">
          <b>No video saved for this swing</b>
          <span>Your numbers are below. New swings you film keep their video.</span>
        </div>
      )}
      <Explain m={shown} />
      <Confidence c={swing.confidence} />
      <div role="group" aria-label="Swing position" className="d-tiles3">
        {MOMENTS.map((m) => (
          <button
            key={m.phase}
            className="d-tile h96"
            aria-pressed={m.phase === phase}
            onClick={() => pickMoment(m)}
          >
            <Badge n={swing.score.phases[m.phase]} size={40} />
            <b>{m.label}</b>
          </button>
        ))}
      </div>
      <section className="d-section g8">
        <h2 className="d-eyebrow">{LIST_TITLE[phase]}</h2>
        <ol className="d-list">
          {rows.map((m) => (
            <li key={m.key} className={`an-num ${m.key === metric ? "on" : ""}`}>
              <button aria-pressed={m.key === metric} onClick={() => pickMetric(m.key)}>
                <span className="txt">
                  <b>{plainLabel(m)}</b>
                  <span>
                    You {showValue(m.value, m.unit)} · Pros {showRange(m)}
                  </span>
                </span>
                <Badge n={rank(m)} size={36} />
              </button>
            </li>
          ))}
        </ol>
        <p className="d-fine">
          Tap a number to compare it with the pros. Distances are in torso lengths, so golfers of any size
          compare.
        </p>
      </section>
      <TempoCard swing={swing} />
      <a className="d-btn outline" href={`#/share/${encodeURIComponent(from.session)}`}>
        Share or ask a coach
      </a>
    </Screen>
  );
}

/** The lesson for one measurement: what you and the pros do differently, and why it matters. */
function Explain({ m }) {
  const off = m.side !== 0;
  return (
    <section className="d-card an-why" aria-live="polite">
      <h2 className="d-h24">{off ? m.short || m.label : `${plainLabel(m)}: like the pros`}</h2>
      <div>
        <h3 className="d-eyebrow">{off ? "WHAT'S DIFFERENT" : "WHAT YOU SHARE"}</h3>
        <p className="d-body">
          {m.pro_line} {off ? gapText(m) : "So do you."}
        </p>
      </div>
      <div>
        <h3 className="d-eyebrow">WHY IT MATTERS</h3>
        <p className="d-body">
          {m.why} {off && m.cost}
        </p>
      </div>
      {rank(m) >= 4 && (
        <a className="d-btn h52" href={drillsHref(m.key)}>
          Drills to fix it
        </a>
      )}
    </section>
  );
}

/** "Dec 22", with a number when that day has more than one swing (1 = the first one filmed). */
function swingName(w, swings) {
  const day = swings.filter((x) => x.session.slice(0, 10) === w.session.slice(0, 10));
  return shortDate(w.session) + (day.length > 1 ? `, swing ${day.length - day.indexOf(w)}` : "");
}
