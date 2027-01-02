// One analyzed session (#/s/<name>): pick Setup / Top / Impact, see your photo against a typical
// pro, and every measurement at that position with its score and a link to its drills.
import { useState } from "react";
import { api } from "../api.js";
import { drillsHref } from "../ui.jsx";
import { Back, Badge, Confidence, ErrorCard, Screen, SkeletonList, shortDate, useLoad } from "../kit.jsx";
import Photo from "../photo.jsx";
import { PHASE_NAMES } from "./Progress.jsx";

const KIND = { range: "Range session", analysis: "Swing analysis", full: "Full analysis" };
const LIST_TITLE = { setup: "AT SETUP", top: "AT THE TOP", impact: "AT IMPACT" };

/** One session's scores by swing position. phase: the position to open on. */
export default function Session({ name, phase: phase0 }) {
  const r = useLoad(() => Promise.all([api.session(name), api.history().catch(() => null)]), [name]);
  const [s, hist] = r.data || [];
  const [picked, setPicked] = useState(null);
  const head = (sub) => (
    <div className="d-head">
      <Back href="#/history" label="History" />
      <h1 className="d-title" style={{ letterSpacing: "-0.02em", lineHeight: 1.1 }}>
        {shortDate(name)}
      </h1>
      {sub && <span className="d-sub">{sub}</span>}
    </div>
  );
  if (r.error)
    return (
      <Screen className="top56" rise={false}>
        {head()}
        <ErrorCard error={r.error} onRetry={r.reload} />
      </Screen>
    );
  if (!s)
    return (
      <Screen className="top56" rise={false}>
        {head()}
        <SkeletonList />
      </Screen>
    );

  const kind = hist?.sessions?.find((h) => h.session === name)?.kind;
  const phases = ["setup", "top", "impact"];
  const worst = phases.reduce(
    (a, b) => ((s.score.phases[b] ?? 0) > (s.score.phases[a] ?? 0) ? b : a),
    "impact",
  );
  const phase = picked || (phases.includes(phase0) ? phase0 : worst);
  const rows = s.score.metrics.filter((m) => m.phase === phase);
  const top = rows.reduce(
    (a, m) => (!a || (m.rank_urgency ?? m.urgency) > (a.rank_urgency ?? a.urgency) ? m : a),
    null,
  );
  return (
    <Screen className="top56">
      {head(KIND[kind] || (s.swing_count > 1 ? "Full analysis" : "Swing analysis"))}
      <div role="group" aria-label="Swing position" className="d-tiles3">
        {phases.map((p) => (
          <button key={p} className="d-tile h96" aria-pressed={p === phase} onClick={() => setPicked(p)}>
            <Badge n={s.score.phases[p]} size={40} />
            <b>{PHASE_NAMES[p]}</b>
          </button>
        ))}
      </div>
      <Photo
        key={phase}
        session={name}
        data={s}
        phase={phase}
        metric={top?.key}
        link={`#/analysis/${encodeURIComponent(name)}?metric=${top?.key || ""}&view=video`}
      />
      <section className="d-section g8">
        <h2 className="d-eyebrow">{LIST_TITLE[phase]}</h2>
        <ol className="d-list">
          {rows.map((m) => {
            const n = m.rank_urgency ?? m.urgency;
            return (
              <li key={m.key} className="d-row" style={{ gap: 12, padding: "12px 16px 12px 20px" }}>
                <span className="txt">
                  <b>{m.label.replace(/ (at|at the) (impact|top|setup)$/i, "")}</b>
                  <span>{n >= 4 ? m.short || m.issue : "Same as the pros"}</span>
                </span>
                {n >= 4 && (
                  <a href={drillsHref(m.key)} className="d-chip" style={{ height: 36, fontWeight: 800 }}>
                    Drills ›
                  </a>
                )}
                <Badge n={n} size={36} />
              </li>
            );
          })}
        </ol>
      </section>
      <Confidence c={s.confidence} />
    </Screen>
  );
}
