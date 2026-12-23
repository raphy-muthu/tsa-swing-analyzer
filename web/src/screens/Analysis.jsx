// Analysis tab (#/analysis[/<session>[/<clip>]]): replay your swing as video or in 3D, with every
// measurement below it. Tapping a number (or Setup / Top / Impact) moves the replay to that moment.
import { useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { drillsHref } from "../ui.jsx";
import { Badge, ErrorCard, Screen, SkeletonList, shortDate, useLoad } from "../kit.jsx";
import { Mascot } from "../Mascot.jsx";
import { MOMENTS, momentOf, showRange, showValue } from "./analysis/moments.js";
import Swing3D from "./analysis/Swing3D.jsx";
import SwingVideo from "./analysis/SwingVideo.jsx";

const LIST_TITLE = { setup: "AT SETUP", top: "AT THE TOP", impact: "AT IMPACT" };
const rank = (m) => m.rank_urgency ?? m.urgency;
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
        <p className="d-body">Film a swing, then replay it here with your numbers.</p>
        <a className="d-btn h52" style={{ alignSelf: "stretch" }} href="#/range">
          Film my first swing
        </a>
      </section>
    </Screen>
  );
}

function Swing({ swing, from, swings, metric0, view0 }) {
  const all = swing.score.metrics;
  const first = all.find((m) => m.key === metric0) || worstOf(all);
  const [metric, setMetric] = useState(first.key);
  const [view, setView] = useState(view0 === "3d" || (!swing.has_video && swing.has_3d) ? "3d" : "video");
  const [target, setTarget] = useState({ s: momentOf(swing, first.key), n: 0 });
  const at = useRef(target.s); // where the replay is now, so the other view opens at the same place
  const top = useRef(null);
  const phase = all.find((m) => m.key === metric).phase;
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
      </div>
      <div className="d-cams two" role="radiogroup" aria-label="View">
        {[
          ["video", "Video"],
          ["3d", "3D"],
        ].map(([k, l]) => (
          <button key={k} role="radio" aria-checked={view === k} onClick={() => pickView(k)}>
            {l}
          </button>
        ))}
      </div>
      {view === "3d" ? (
        <Swing3D {...shared} metric={metric} />
      ) : swing.has_video ? (
        <SwingVideo {...shared} />
      ) : (
        <div className="an-empty" role="status">
          <b>No video saved for this swing</b>
          <span>Your numbers are below. New swings you film keep their video.</span>
        </div>
      )}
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
                  <b>{m.label.replace(/ (at|at the) (impact|top|setup)$/i, "")}</b>
                  <span>
                    You {showValue(m.value, m.unit)} · Pros {showRange(m)}
                  </span>
                </span>
                <Badge n={rank(m)} size={36} />
              </button>
              {m.key === metric && rank(m) >= 4 && (
                <p>
                  <span>{m.short || m.issue}</span>
                  <a className="d-chip" href={drillsHref(m.key)}>
                    Drills ›
                  </a>
                </p>
              )}
            </li>
          ))}
        </ol>
        <p className="d-fine">
          Tap a number to see that moment. Distances are in torso lengths, so golfers of any size compare.
        </p>
      </section>
    </Screen>
  );
}

/** "Dec 22", with a number when that day has more than one swing (1 = the first one filmed). */
function swingName(w, swings) {
  const day = swings.filter((x) => x.session.slice(0, 10) === w.session.slice(0, 10));
  return shortDate(w.session) + (day.length > 1 ? `, swing ${day.length - day.indexOf(w)}` : "");
}
