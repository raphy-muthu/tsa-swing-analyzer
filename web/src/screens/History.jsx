// Swing history: every range session and swing analysis, newest first, grouped by month.
import {
  Back,
  Badge,
  Chev,
  ErrorCard,
  ICONS,
  Screen,
  Shim,
  monthOf,
  plural,
  shortDate,
  useLoad,
} from "../kit.jsx";
import { api } from "../api.js";
import { Icon } from "../icons.jsx";
import { Mascot } from "../Mascot.jsx";

const KIND = { range: "Range session", analysis: "Swing analysis", full: "Full analysis" };

/** Every session, newest first, by month. */
export default function History() {
  const h = useLoad(() => api.history(), []);
  const head = (
    <div className="d-head" style={{ padding: "0 4px" }}>
      <Back href="#/" label="Progress" />
      <h1 className="d-title" style={{ letterSpacing: "-0.02em", lineHeight: 1.1 }}>
        Swing history
      </h1>
    </div>
  );
  if (h.error)
    return (
      <Screen className="narrow top56" rise={false}>
        {head}
        <ErrorCard error={h.error} onRetry={h.reload} />
      </Screen>
    );
  if (!h.data)
    return (
      <Screen className="narrow top56" rise={false}>
        {head}
        <Shim h={72 * 3} r={22} />
      </Screen>
    );

  const groups = [];
  for (const s of h.data.sessions) {
    const m = monthOf(s.date);
    if (!groups.length || groups[groups.length - 1].m !== m) groups.push({ m, rows: [] });
    groups[groups.length - 1].rows.push(s);
  }
  return (
    <Screen className="narrow top56" style={{ gap: 26 }}>
      {head}
      {!groups.length && (
        <section className="d-card d-section g14" style={{ alignItems: "center", textAlign: "center" }}>
          <Mascot pose="sleep" size={100} />
          <h2 className="d-h24">No sessions yet</h2>
          <a className="d-btn h52" style={{ alignSelf: "stretch" }} href="#/range">
            Film my first swing
          </a>
        </section>
      )}
      {groups.map((g) => (
        <section key={g.m} className="d-section g8">
          <h2 className="d-eyebrow" style={{ margin: "0 4px" }}>
            {g.m}
          </h2>
          <div className="d-list">
            {g.rows.map((s) => (
              <Row key={s.session} s={s} />
            ))}
          </div>
        </section>
      ))}
    </Screen>
  );
}

function Row({ s }) {
  const range = s.kind === "range";
  const sub = range
    ? s.check
      ? `Swing check ${s.check.passed ? "passed" : "not yet"}`
      : s.finished
        ? plural(s.swings, "swing")
        : "Not finished"
    : plural(s.swings, "swing");
  return (
    <a className="d-row" href={`#/s/${encodeURIComponent(s.session)}`}>
      <span className="d-ico" aria-hidden="true">
        {range ? ICONS.ball : ICONS.camera}
      </span>
      <span className="txt">
        <b>{KIND[s.kind] || "Session"}</b>
        <span>
          {shortDate(s.date)} · {sub}
        </span>
      </span>
      {s.check && s.check.start != null && s.check.now != null ? (
        <span
          role="img"
          aria-label={`Swing check: ${s.check.start} to ${s.check.now}`}
          style={{ display: "flex", alignItems: "center", gap: 6 }}
        >
          <Badge n={s.check.start} size={30} label="" />
          <Icon
            name="arrow"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          />
          <Badge n={s.check.now} size={30} label="" />
        </span>
      ) : (
        <Badge n={s.overall} size={34} />
      )}
      <Chev />
    </a>
  );
}
