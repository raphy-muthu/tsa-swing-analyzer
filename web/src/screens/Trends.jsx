// "Your fixes" on the Progress tab: for each fault worked on, its score over time (lower is better), the
// drills done, and how many retests in a row it held. The words come from engine/progress.js.
import { useState } from "react";
import { plural, shortDate } from "../kit.jsx";

const W = 320,
  H = 112,
  PAD = { l: 26, r: 26, t: 14, b: 22 };
const y = (u) => PAD.t + ((u - 1) / 9) * (H - PAD.t - PAD.b); // 1 (like the pros) at the top

/** One fault's scores as a line. Filled dot: swings you filmed. Ring: a swing check. */
function Chart({ points, label }) {
  const [on, setOn] = useState(null);
  const last = points.length - 1;
  const x = (i) => (last ? PAD.l + (i / last) * (W - PAD.l - PAD.r) : W / 2);
  const say = (p) =>
    `${shortDate(p.session)}: ${p.urgency}, ${p.kind === "check" ? "swing check" : "filmed swings"}`;
  const shown = on ?? last;
  return (
    <figure className="d-trend">
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${label}, score over time. Lower is better.`}>
        <rect x="0" y={y(1) - 9} width={W} height={y(3.5) - y(1) + 9} rx="8" fill="var(--rough)" />
        <text x="6" y={y(3.5) - 6} className="lbl">
          Pro range
        </text>
        <polyline
          points={points.map((p, i) => `${x(i)},${y(p.urgency)}`).join(" ")}
          fill="none"
          stroke="var(--ink)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {points.map((p, i) => (
          <g
            key={i}
            tabIndex="0"
            role="img"
            aria-label={say(p)}
            onPointerEnter={() => setOn(i)}
            onPointerLeave={() => setOn(null)}
            onFocus={() => setOn(i)}
            onBlur={() => setOn(null)}
            onClick={() => setOn(i)}
          >
            <circle cx={x(i)} cy={y(p.urgency)} r="16" fill="transparent" />
            <circle
              cx={x(i)}
              cy={y(p.urgency)}
              r={i === shown ? 6 : 4.5}
              fill={p.kind === "check" ? "var(--card)" : "var(--ink)"}
              stroke={p.kind === "check" ? "var(--ink)" : "var(--card)"}
              strokeWidth="2"
            />
            {(i === 0 || i === last || i === on) && (
              <text
                x={x(i)}
                y={y(p.urgency) + (p.urgency > 8 ? -10 : 19)}
                textAnchor="middle"
                className="num"
              >
                {p.urgency}
              </text>
            )}
          </g>
        ))}
      </svg>
      <figcaption className="d-fine">{say(points[shown])}</figcaption>
    </figure>
  );
}

/** A line for each fault worked on, from the first score to now. faults: from api.progress(). */
export function Trends({ faults }) {
  const [all, setAll] = useState(false);
  if (!faults?.length) return null;
  const shown = all ? faults : faults.slice(0, 2);
  return (
    <section className="d-section">
      <div style={{ margin: "0 4px" }}>
        <h2 className="d-h24">Your fixes</h2>
        <p className="d-fine">Scores go from 10 to 1. Lower is more like the pros.</p>
      </div>
      {shown.map((f) => (
        <article key={f.metric} className="d-card d-section g8" style={{ padding: 18 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <a href={`#/drills/${f.family}?metric=${f.metric}`} style={{ fontSize: 17, fontWeight: 800 }}>
              {f.label} ›
            </a>
            {f.streak > 0 && <span className="d-pill">Kept it {plural(f.streak, "time")}</span>}
          </div>
          <Chart points={f.points} label={f.label} />
          <p className="d-body">{f.line}</p>
          {f.drills.length > 1 && <p className="d-fine">Drills: {f.drills.join(", ")}</p>}
        </article>
      ))}
      {faults.length > 2 && !all && (
        <button className="d-link" onClick={() => setAll(true)}>
          Show all {faults.length}
        </button>
      )}
    </section>
  );
}
