// Progress tab (home): what to fix first, the three swing positions with their scores, and the
// way into Swing history. The first-visit tutorial is Tour.jsx; "Replay tour" at the bottom reopens it.
import { api } from "../api.js";
import {
  Badge,
  Chev,
  ErrorCard,
  Screen,
  SkeletonList,
  Tags,
  cap,
  plural,
  shortDate,
  useLoad,
} from "../kit.jsx";
import { Icon } from "../icons.jsx";
import { Mascot } from "../Mascot.jsx";
import { useDemos } from "../demo.js";
import * as tour from "../tour.js";
import { Trends } from "./Trends.jsx";

export const PHASE_NAMES = { setup: "Setup", top: "Top", impact: "Impact" };

/** The home tab: the fault to fix first, the three scores and the trends. */
export default function Progress() {
  const ov = useLoad(
    () => Promise.all([api.overview(), api.history(), api.progress().catch(() => null)]),
    [],
  );
  const [data, hist, prog] = ov.data || [];
  const empty = data && !data.history.length && !hist?.sessions?.length;

  const demo = hist?.sessions?.[0]?.demo; // no swing of their own yet
  const title = (date) => (
    <div className="d-titlerow">
      <h1 className="d-title">Progress</h1>
      {date && <span className="d-sub">{date}</span>}
    </div>
  );
  if (ov.error)
    return (
      <Screen className="narrow g36" rise={false}>
        {title()}
        <ErrorCard error={ov.error} onRetry={ov.reload} />
      </Screen>
    );
  if (!data)
    return (
      <Screen className="narrow g36" rise={false}>
        {title()}
        <SkeletonList />
      </Screen>
    );
  if (empty)
    return (
      <Screen className="narrow g36">
        {title()}
        <Empty />
        <ReplayTour />
      </Screen>
    );

  const L = data.latest;
  const ff = L?.score?.fix_first;
  const sessions = hist?.sessions || [];
  const adding = data.adding?.[0]; // added on its own, not for a range session
  const reading = adding || data.running?.[0];
  const oldest = sessions[sessions.length - 1];
  return (
    <Screen className="narrow g36" scrollRef={null}>
      {title(L && (demo ? "Demo swing" : shortDate(L.name)))}
      {reading && (
        <a
          className="d-card d-row"
          href={adding ? `#/add/${encodeURIComponent(adding)}` : "#/range"}
          style={{ minHeight: 64, padding: "0 16px 0 20px" }}
        >
          <span className="d-steps">
            <i className="spin an-spin" style={{ display: "block" }} />
          </span>
          <span className="txt">
            <b>Reading your swings</b>
            <span>{shortDate(reading)}</span>
          </span>
          <Chev />
        </a>
      )}
      <section className="d-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {ff ? (
          <>
            <span className="d-eyebrow flag">FIX FIRST</span>
            <div className="d-section" style={{ gap: 12 }}>
              <h2 className="d-title" style={{ letterSpacing: "-0.02em", lineHeight: 1.1 }}>
                {ff.short}
              </h2>
              <Tags items={ff.causes} />
              {L.confidence && L.confidence.level !== "high" && (
                <span className="d-sub">
                  {cap(L.confidence.level)} confidence. {L.confidence.reasons[0]}
                </span>
              )}
            </div>
            <a className="d-btn h52" href="#/range" data-tour="practice">
              Start a range session
            </a>
            <a
              className="d-link"
              style={{ margin: "-6px 0 -10px", minHeight: 40 }}
              href={`#/analysis/${encodeURIComponent(L.name)}?metric=${ff.key}`}
            >
              See it in your swing ›
            </a>
          </>
        ) : (
          <>
            <span className="d-eyebrow" style={{ color: "var(--good)" }}>
              NOTHING TO FIX
            </span>
            <h2 className="d-title" style={{ letterSpacing: "-0.02em", lineHeight: 1.1 }}>
              Every position is in the pro range
            </h2>
            <a className="d-btn h52" href="#/range">
              Start a range session
            </a>
          </>
        )}
      </section>
      {L && (
        <section className="d-section">
          <div style={{ margin: "0 4px" }}>
            <h2 className="d-h24">Swing positions</h2>
            {L.checked && (
              <p className="d-fine">
                With your swing check from {shortDate(L.checked.session)}: {L.checked.label.toLowerCase()}{" "}
                {L.checked.start} → {L.checked.now}
              </p>
            )}
          </div>
          <div className="d-tiles3" data-tour="score">
            {["setup", "top", "impact"].map((ph) => (
              <a key={ph} className="d-tile" href={`#/s/${encodeURIComponent(L.name)}?phase=${ph}`}>
                <Badge n={L.score.phases[ph]} size={44} />
                <b>{PHASE_NAMES[ph]}</b>
              </a>
            ))}
          </div>
        </section>
      )}
      <Trends faults={prog?.faults} />
      <div className="d-section">
        <a
          className="d-card d-row"
          href="#/add"
          style={{ minHeight: 64, padding: "0 16px 0 20px", borderRadius: 24 }}
        >
          <span aria-hidden="true" style={{ display: "grid" }}>
            <Icon
              name="plus"
              width="24"
              height="24"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </span>
          <span className="txt">
            <b>Add a swing</b>
            <span>No range session needed</span>
          </span>
          <Chev />
        </a>
        <a
          className="d-card d-row"
          href="#/history"
          style={{ minHeight: 64, padding: "0 16px 0 20px", borderRadius: 24 }}
        >
          <span aria-hidden="true" style={{ display: "grid" }}>
            <Icon
              name="clock"
              width="24"
              height="24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </span>
          <span className="txt">
            <b>Swing history</b>
            <span>
              {sessions.length
                ? `${plural(sessions.length, "session")}, since ${shortDate(oldest.date)}`
                : "No sessions yet"}
            </span>
          </span>
          <Chev />
        </a>
      </div>
      <ReplayTour />
    </Screen>
  );
}

/** Reopens the first-visit tutorial, and the way back to the landing page. */
function ReplayTour() {
  return (
    <div style={{ display: "flex", justifyContent: "center", gap: 24 }}>
      <button className="d-link" style={{ color: "var(--mute)" }} onClick={tour.start}>
        Replay tour
      </button>
      <a className="d-link" style={{ color: "var(--mute)" }} href="#/about">
        About the app
      </a>
    </div>
  );
}

/** "Try a demo swing", when the app has one. */
export function DemoLink() {
  if (!useDemos().length) return null;
  return (
    <a className="d-link" href="#/demo">
      Or try a demo swing ›
    </a>
  );
}

function Empty() {
  return (
    <section
      className="d-card"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: 14,
        padding: "28px 24px",
      }}
    >
      <Mascot pose="sleep" size={110} />
      <h2 className="d-h24">No swings yet</h2>
      <p className="d-body">Film 1 or 2 to find your fault.</p>
      <a className="d-btn h52" style={{ alignSelf: "stretch" }} href="#/range" data-tour="practice">
        Film my first swing
      </a>
      <DemoLink />
    </section>
  );
}

/** Where the phone goes, drawn from above. Also used by the tour and the landing page. */
export function FilmDiagram({ w = 320, h = 230 }) {
  const t = { fontSize: 14, fontWeight: 800, fontFamily: "-apple-system,system-ui,sans-serif" };
  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 320 234"
      role="img"
      aria-label="Seen from above: the phone leans on your bag well behind your hands, aimed down the target line past the ball."
    >
      <line x1="196" y1="24" x2="196" y2="226" stroke="#666" strokeWidth="2" strokeDasharray="6 7" />
      <line x1="196" y1="24" x2="196" y2="4" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M197 4 L216 10 L197 16 Z" fill="#F4C542" />
      <text x="224" y="16" fill="#b3b3b3" {...t}>
        Target
      </text>
      <circle cx="196" cy="64" r="6" fill="#fff" />
      <text x="210" y="69" fill="#b3b3b3" {...t}>
        Ball
      </text>
      <circle cx="140" cy="64" r="11" fill="#fff" />
      <text x="96" y="69" fill="#b3b3b3" {...t}>
        You
      </text>
      <circle cx="170" cy="208" r="18" fill="#3a3329" stroke="#c9a16a" strokeWidth="2.5" />
      <rect x="160" y="180" width="20" height="10" rx="3" fill="oklch(0.8 0.14 155)" />
      <path d="M170 180 L170 88" stroke="oklch(0.8 0.14 155)" strokeWidth="2" strokeDasharray="3 5" />
      <path
        d="M163 96 L170 86 L177 96"
        fill="none"
        stroke="oklch(0.8 0.14 155)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text x="206" y="204" fill="#fff" {...t}>
        Phone on
      </text>
      <text x="206" y="221" fill="#fff" {...t}>
        your bag
      </text>
    </svg>
  );
}
