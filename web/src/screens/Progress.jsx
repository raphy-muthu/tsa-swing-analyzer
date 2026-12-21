// Progress tab (home): what to fix first, the three swing positions with their scores, and the
// way into Swing history. Sends a brand-new user to the First run pages (also in this file).
import { useEffect } from "react";
import { api } from "../api.js";
import {
  Badge,
  Chev,
  Dots,
  ErrorCard,
  ICONS,
  PagerTrack,
  Screen,
  SkeletonList,
  Tags,
  plural,
  shortDate,
  useLoad,
  usePager,
} from "../kit.jsx";
import { Icon } from "../icons.jsx";

const FIRST = "swing.firstRunDone";
const firstRunDone = () => {
  try {
    return !!localStorage.getItem(FIRST);
  } catch {
    return true;
  }
};
const markFirstRun = () => {
  try {
    localStorage.setItem(FIRST, "1");
  } catch {
    /* private mode */
  }
};
export const PHASE_NAMES = { setup: "Setup", top: "Top", impact: "Impact" };

export default function Progress() {
  const ov = useLoad(() => Promise.all([api.overview(), fetch("/api/history").then((r) => r.json())]), []);
  const [data, hist] = ov.data || [];
  const empty = data && !data.history.length && !hist?.sessions?.length;
  useEffect(() => {
    if (empty && !firstRunDone()) window.location.hash = "/welcome";
  }, [empty]);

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
      </Screen>
    );

  const L = data.latest;
  const ff = L?.score?.fix_first;
  const sessions = hist?.sessions || [];
  const oldest = sessions[sessions.length - 1];
  return (
    <Screen className="narrow g36" scrollRef={null}>
      {title(L && shortDate(L.name))}
      {data.running?.length > 0 && (
        <a className="d-card d-row" href="#/range" style={{ minHeight: 64, padding: "0 16px 0 20px" }}>
          <span className="d-steps">
            <i className="spin an-spin" style={{ display: "block" }} />
          </span>
          <span className="txt">
            <b>Reading your swings</b>
            <span>{shortDate(data.running[0])}</span>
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
            </div>
            <a className="d-btn h52" href="#/range">
              Start a range session
            </a>
            {L.has_3d && (
              <a
                className="d-link"
                style={{ margin: "-6px 0 -10px", minHeight: 40 }}
                href={`#/see3d/${encodeURIComponent(L.name)}?metric=${ff.key}`}
              >
                See it in 3D ›
              </a>
            )}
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
          <h3 className="d-h24" style={{ margin: "0 4px" }}>
            Swing positions
          </h3>
          <div className="d-tiles3">
            {["setup", "top", "impact"].map((ph) => (
              <a key={ph} className="d-tile" href={`#/s/${encodeURIComponent(L.name)}?phase=${ph}`}>
                <Badge n={L.score.phases[ph]} size={44} />
                <b>{PHASE_NAMES[ph]}</b>
              </a>
            ))}
          </div>
        </section>
      )}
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
    </Screen>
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
      <span className="d-panel" style={{ width: 120, height: 150, borderRadius: 20 }}>
        <img src="/diagrams/bag-at-impact-right.svg" alt="" style={{ height: 130, width: 100 }} />
      </span>
      <h2 className="d-h24">No swings yet</h2>
      <p className="d-body">Film 1 or 2 to find your fault.</p>
      <a className="d-btn h52" style={{ alignSelf: "stretch" }} href="#/range">
        Film my first swing
      </a>
    </section>
  );
}

// First run: three swipeable pages. Any way out marks it done.
const PAGES = ["Fix one thing", "How it works", "Film from behind"];
export function FirstRun() {
  const pg = usePager(3);
  const last = pg.page === 2;
  const leave = (to) => () => {
    markFirstRun();
    window.location.hash = to;
  };
  return (
    <div className="d-paged" {...pg.handlers}>
      <div style={{ display: "flex", justifyContent: "flex-end", minHeight: 44, marginBottom: -12 }}>
        {!last && (
          <button className="d-link" style={{ fontSize: 17, color: "var(--mute)" }} onClick={leave("/")}>
            Skip
          </button>
        )}
      </div>
      <PagerTrack pager={pg}>
        <section className="d-page">
          <div className="d-pair even">
            <figure>
              <div className="d-panel" style={{ height: "min(300px, 36dvh)" }}>
                <img
                  src="/diagrams/bag-at-impact-right.svg"
                  alt="A good impact position"
                  style={{ height: 260, width: 150 }}
                />
              </div>
              <figcaption className="d-cap big good">✓ The pros</figcaption>
            </figure>
            <figure>
              <div className="d-panel wrong" style={{ height: "min(300px, 36dvh)" }}>
                <img
                  src="/diagrams/bag-at-impact-wrong.svg"
                  alt="A common fault at impact"
                  style={{ height: 260, width: 150 }}
                />
              </div>
              <figcaption className="d-cap big bad">✕ Your one fault</figcaption>
            </figure>
          </div>
          <div className="d-section g8">
            <h1 className="d-title44">Fix one thing at a time.</h1>
            <p className="d-body">Film a swing. We find what matters most.</p>
          </div>
        </section>
        <section className="d-page">
          <h1 className="d-title44">How it works</h1>
          <ol className="d-section" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {[
              ["camera", "Film", "1 or 2 swings"],
              ["target", "Find", "Your fault, judged against tour pros"],
              ["ball", "Practice", "Your bucket, coached ball by ball"],
            ].map(([ic, b, s]) => (
              <li key={b} className="d-steprow">
                <span className="d-ico" aria-hidden="true">
                  {ICONS[ic]}
                </span>
                <span className="d-section g2">
                  <b>{b}</b>
                  <span className="d-sub">{s}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
        <section className="d-page">
          <h1 className="d-title44">Film from behind</h1>
          <div className="d-panel" style={{ height: "min(260px, 31dvh)" }}>
            <FilmDiagram />
          </div>
          <p className="d-body">The camera tells you when you're in frame.</p>
        </section>
      </PagerTrack>
      <Dots pager={pg} names={PAGES} />
      <div className="d-section g2" style={{ gap: 4 }}>
        {last ? (
          <button className="d-btn h60" onClick={leave("/range")}>
            Film my first swing
          </button>
        ) : (
          <button className="d-btn h60" onClick={() => pg.go(pg.page + 1)}>
            Next
          </button>
        )}
        {last && (
          <button className="d-link" style={{ color: "var(--mute)" }} onClick={leave("/")}>
            Look around first
          </button>
        )}
      </div>
    </div>
  );
}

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
