// Learn: four pages that teach a drill the first time it appears (why, what it looks like, how, how you know).
import { Dots, Gear, PagerTrack, Pair, Tags, usePager } from "../../kit.jsx";
import Photo from "../../photo.jsx";
import { dose } from "./shared.js";

/** The pages that teach a new drill. onSkip: goes on to the drill, from "Skip" or the last page. */
export function Learn({ d, focus, name, block, onSkip }) {
  const pages = [];
  if (focus) pages.push("Why");
  if (d.diagram) pages.push("What it looks like");
  pages.push("Do it");
  const pg = usePager(pages.length);
  const last = pg.page === pages.length - 1;
  const steps = d.short_steps || d.steps || [];
  return (
    <div className="d-paged" style={{ gap: 22 }} {...pg.handlers}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 48 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <b style={{ fontSize: 17, fontWeight: 800 }}>{d.name}</b>
          {block.level && (
            <span
              style={{
                padding: "3px 10px",
                borderRadius: 999,
                boxShadow: "inset 0 0 0 2px var(--ink)",
                fontSize: 13,
                fontWeight: 800,
                flex: "none",
              }}
            >
              {block.level}
            </span>
          )}
        </span>
        <button
          className="d-link"
          style={{ fontSize: 17, color: "var(--mute)", minHeight: 48 }}
          onClick={onSkip}
        >
          Skip
        </button>
      </div>
      <PagerTrack pager={pg}>
        {pages.map((p) => (
          <section key={p} className="d-page" style={{ gap: 22 }}>
            {p === "Why" && (
              <>
                <div className="d-section g8" style={{ marginBottom: -6 }}>
                  <h1 className="d-title">{focus.coach || focus.headline}</h1>
                  <Tags items={focus.causes} big />
                </div>
                <Photo
                  session={name}
                  metric={focus.metric}
                  toggles={false}
                  legend
                  maxH={Math.min(380, Math.round(window.innerHeight * 0.45))}
                />
              </>
            )}
            {p === "What it looks like" && (
              <>
                <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>
                  What it looks like
                </span>
                <Pair
                  d={d}
                  even
                  height="min(380px, 45dvh)"
                  img={[150, 340]}
                  img2={[150, 340]}
                  capClass="big"
                />
              </>
            )}
            {p === "Do it" && (
              <>
                <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>Do it</span>
                <Gear gear={d.gear?.filter((g) => g !== "phone")} label={null} big />
                <ol className="d-section" style={{ listStyle: "none", margin: 0, padding: 0 }}>
                  {steps.map((t, i) => (
                    <li
                      key={i}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 16,
                        minHeight: 76,
                        padding: "0 18px",
                        borderRadius: 22,
                        background: "var(--card)",
                      }}
                    >
                      <span
                        style={{
                          flex: "none",
                          width: 40,
                          height: 40,
                          borderRadius: 999,
                          background: "var(--ink)",
                          color: "var(--bg)",
                          display: "grid",
                          placeItems: "center",
                          fontSize: 24,
                          fontWeight: 800,
                        }}
                      >
                        {i + 1}
                      </span>
                      <b
                        style={{
                          fontSize: d.short_steps ? 24 : 17,
                          fontWeight: d.short_steps ? 800 : 500,
                          lineHeight: 1.2,
                        }}
                      >
                        {t}
                      </b>
                    </li>
                  ))}
                </ol>
                {d.cue && (
                  <div
                    className="d-section"
                    style={{
                      gap: 4,
                      padding: "16px 18px",
                      borderRadius: 22,
                      boxShadow: "inset 0 0 0 2px var(--ink)",
                    }}
                  >
                    <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>
                      Your swing thought
                    </span>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 34,
                        fontWeight: 800,
                        letterSpacing: "-0.025em",
                        lineHeight: 1.08,
                      }}
                    >
                      “{d.cue}”
                    </p>
                  </div>
                )}
              </>
            )}
          </section>
        ))}
      </PagerTrack>
      {pages.length > 1 && <Dots pager={pg} names={pages} />}
      {last ? (
        <button className="d-btn big" onClick={onSkip}>
          Start{dose(block, d) ? ` · ${dose(block, d)}` : ""}
        </button>
      ) : (
        <button className="d-btn big" onClick={() => pg.go(pg.page + 1)}>
          Next
        </button>
      )}
    </div>
  );
}
