// A coach's assignment on the Range tab: choose it or the app's own pick (Start), and the note (Plan).
import { drillById, RUNGS } from "../../engine/practice.js";
import { METRICS } from "../../engine/scoring.js";
import { shortDate } from "../../kit.jsx";

/** What the coach assigned, with their note. a: the assignment. */
export function CoachNote({ a, title = "YOUR COACH ASSIGNED" }) {
  if (!a) return null;
  return (
    <section className="d-card d-section g8" style={{ padding: 18 }}>
      <h2 className="d-eyebrow flag">{title}</h2>
      <b style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.15 }}>{drillById(a.drill).name}</b>
      <span className="d-sub">
        For {METRICS[a.metric][0].toLowerCase()} · Level: {RUNGS[a.rung]} · Swing from {shortDate(a.date)}
      </span>
      {a.note && (
        <p className="d-body" style={{ overflowWrap: "anywhere" }}>
          “{a.note}”
        </p>
      )}
    </section>
  );
}

/** Choose between the coach's pick and the app's own for the next session. */
export function CoachPick({ a, on, onChange, onRemove }) {
  return (
    <div className="d-section">
      <CoachNote a={a} />
      <div className="d-chips" role="radiogroup" aria-label="What to work on">
        <button role="radio" aria-checked={on} className="d-chip choice" onClick={() => onChange(true)}>
          Coach's pick
        </button>
        <button role="radio" aria-checked={!on} className="d-chip choice" onClick={() => onChange(false)}>
          App's pick
        </button>
        <button className="d-link" style={{ color: "var(--mute)" }} onClick={onRemove}>
          Remove
        </button>
      </div>
    </div>
  );
}
