// Reading your swings: progress while the engine analyzes the clips, then the result.
import { useEffect, useState } from "react";
import { Gear } from "../../kit.jsx";
import { readProblem } from "../../readError.js";

export const STEPS = ["Finding the swing", "Finding address", "Measuring your body", "Comparing with pros"];
/** gear: the "Get ready" list (range sessions). onEarlier: offers earlier swings when these can't be read. */
export function Reading({ s, local, tabBar, onAgain, onEarlier, gear = true, againLabel = "Film again" }) {
  const [k, setK] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setK((x) => (x >= 3 ? (clearInterval(t), x) : x + 1)), 1100);
    return () => clearInterval(t);
  }, []);
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSecs((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (s.failed) {
    const problem = readProblem(s.error);
    return (
      <>
        <div className="d-scroll" style={{ justifyContent: "space-between" }}>
          <div
            style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 14 }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 56,
                height: 56,
                borderRadius: 14,
                boxShadow: "inset 0 0 0 3px var(--bad)",
                display: "grid",
                placeItems: "center",
                fontSize: 34,
                fontWeight: 800,
                color: "var(--bad)",
              }}
            >
              !
            </span>
            <h1 className="d-title" style={{ lineHeight: 1.08 }}>
              {problem.title || (gear ? "Couldn't read your swings" : "Couldn't read the swing")}
            </h1>
            <p className="d-body">{problem.text}</p>
          </div>
          <div className="d-section" style={{ gap: 4 }}>
            <button className="d-btn" onClick={onAgain}>
              {againLabel}
            </button>
            {onEarlier && (
              <button className="d-btn ghost" onClick={onEarlier}>
                Use earlier swings
              </button>
            )}
          </div>
        </div>
        {tabBar}
      </>
    );
  }
  const total = s.total || 0,
    done = Math.min(s.done || 0, total);
  // Timed on an M2 Mac: about 32 s for one swing, 44 s for two (they run side by side).
  const left = 20 + 12 * (total || 1) - secs;
  return (
    <>
      <div className="d-scroll">
        <div className="d-section" style={{ gap: 6 }}>
          {total > 0 && (
            <span className="d-sub">
              Swing {Math.min(done + 1, total)} of {total}
            </span>
          )}
          <h1 className="d-title">{gear ? "Reading your swings" : "Reading the swing"}</h1>
        </div>
        <div
          style={{
            position: "relative",
            // with a video, the frame takes its shape, so there are no black bars
            ...(local ? { width: "fit-content", maxWidth: "100%", alignSelf: "center" } : { height: 240 }),
            borderRadius: 24,
            overflow: "hidden",
            background: "#000",
            flex: "none",
          }}
        >
          {local && (
            <video
              src={local}
              muted
              playsInline
              autoPlay
              loop
              aria-label="The swing being read"
              style={{ display: "block", maxWidth: "100%", maxHeight: 280, opacity: 0.6 }}
            />
          )}
          <i
            className="an-scan"
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: "40%",
              height: 2,
              background: "#fff",
              boxShadow: "0 0 12px 2px #fff",
            }}
          />
        </div>
        <ol className="d-steps" aria-live="polite">
          {STEPS.slice(0, k + 1).map((l, i) => (
            <li
              key={l}
              className="st-in"
              style={{ fontWeight: i === k ? 800 : 500, color: i < k ? "var(--mute)" : "var(--ink)" }}
            >
              <span className="mk">
                {i < k ? (
                  <span className="ok st-pop">
                    <svg viewBox="0 0 24 24">
                      <path className="st-draw" d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </span>
                ) : (
                  <i className="spin an-spin" />
                )}
              </span>
              {l}
            </li>
          ))}
        </ol>
        <div style={{ flex: 1 }} />
        <section
          className="d-card d-section"
          style={{ padding: "16px 18px", borderRadius: 22, flex: "none" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <b style={{ fontSize: 17, fontWeight: 800 }}>{gear ? "Get ready" : "Time left"}</b>
            <span className="d-sub">
              {left > 5 ? `About ${Math.ceil(left / 5) * 5} s left` : "Almost done"}
            </span>
          </div>
          {gear && <Gear gear={["club", "balls", "bag"]} label={null} />}
        </section>
      </div>
      {tabBar}
    </>
  );
}
