// The retest: did the last fix last? RetestNote says what the next film will measure (Start);
// RetestResult says how it went (Plan).
import { Badge, cap, plural } from "../../kit.jsx";
import { Icon } from "../../icons.jsx";
import { SETUP_FAMILIES } from "../../engine/range.js";

/** Says that the next swings retest the last fix. due: {metric, club, ...}; club: the picked one. */
export function RetestNote({ due, club }) {
  if (!due) return null;
  const other = SETUP_FAMILIES.includes(due.family) && club !== due.club;
  return (
    <section className="d-card d-section g8" style={{ padding: 18 }}>
      <h2 className="d-eyebrow flag">RETEST FIRST</h2>
      <b style={{ fontSize: 17, fontWeight: 800 }}>{due.label}</b>
      <p className="d-body">
        {other
          ? `Your setup changes with the club. Swing your ${due.club} again to see if this fix lasted.`
          : "Your first swings today show if your last fix lasted. Film them before any drills."}
      </p>
    </section>
  );
}

/** focus: the metric this session works on, which can be another one (a coach's pick). */
export function RetestResult({ r, focus }) {
  if (!r) return null;
  const again = focus === r.metric ? " Today works on it again." : "";
  const text = r.held
    ? "You kept this fix. Next time it starts one level harder."
    : r.passed_before
      ? `${cap(r.label.toLowerCase())} came back. That is normal.${again}`
      : `${cap(r.label.toLowerCase())} isn't fixed yet.${again}`;
  const when = r.days > 0 ? `${plural(r.days, "day")} later` : "Later the same day";
  return (
    <section className="d-card d-section g8" style={{ padding: 18 }} aria-label="Retest result">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <h2 className="d-eyebrow" style={{ color: r.held ? "var(--good)" : "var(--warn)" }}>
          {r.held ? "RETEST: IT HELD" : r.passed_before ? "RETEST: IT SLIPPED" : "RETEST: NOT YET"}
        </h2>
        {r.streak > 1 && <span className="d-pill">{r.streak} in a row</span>}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Badge n={r.start} size={40} label={`When you started: ${r.start}`} />
        <Icon
          name="arrow"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        />
        <Badge n={r.now} size={40} label={`Now: ${r.now}`} />
        <span className="d-section" style={{ gap: 0, minWidth: 0 }}>
          <b style={{ fontSize: 17, fontWeight: 800 }}>{r.label}</b>
          <span className="d-sub">{when}</span>
        </span>
      </div>
      <p className="d-body">{text}</p>
    </section>
  );
}
