// The first-visit tutorial: Dimple walks a new golfer through the app in 7 steps.
// It draws over the real screens: each step opens its screen, rings the button it talks about
// (an element with a matching data-tour attribute), and shows Dimple with a speech bubble.
// The steps and the open/closed state live in ../tour.js.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Badge } from "../kit.jsx";
import { Mascot } from "../Mascot.jsx";
import * as tour from "../tour.js";
import { FilmDiagram } from "./Progress.jsx";

/** The on-screen box of a step's target, kept up to date while the screen loads, scrolls or resizes. */
function useTargetBox(target, stepIndex) {
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    setBox(null);
    if (!target) return;
    let el = null,
      raf = 0;
    const started = performance.now();
    const measure = () => {
      el = el?.isConnected ? el : document.querySelector(`[data-tour="${target}"]`);
      if (el) {
        const r = el.getBoundingClientRect();
        setBox((b) =>
          b && b.top === r.top && b.left === r.left && b.width === r.width && b.height === r.height
            ? b
            : { top: r.top, left: r.left, width: r.width, height: r.height },
        );
      }
      // Screens load their data first, so keep looking for a few seconds, then just follow it.
      if (el || performance.now() - started < 4000) raf = requestAnimationFrame(measure);
    };
    measure();
    const once = () => el && el.scrollIntoView({ block: "center", behavior: "instant" });
    const t = setTimeout(once, 50);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [target, stepIndex]);
  return box;
}

/** Extra picture under the bubble for steps that teach something with no button to point at. */
function StepExtra({ id, hasTarget }) {
  if (id === "film")
    return (
      <div className="d-panel" style={{ height: 170, borderRadius: 18 }}>
        <FilmDiagram w={230} h={166} />
      </div>
    );
  if (id === "read" && !hasTarget)
    return (
      <div className="tour-scale" aria-hidden="true">
        {[
          [2, "Like the pros"],
          [5, "Worth a look"],
          [8, "Start here"],
        ].map(([n, t]) => (
          <span key={n}>
            <Badge n={n} size={40} />
            {t}
          </span>
        ))}
      </div>
    );
  return null;
}

/** Draws the open step of the tour, or nothing when it is closed. */
export default function Tour() {
  const i = useSyncExternalStore(tour.subscribe, tour.current);
  const step = i >= 0 ? tour.STEPS[i] : null;
  const card = useRef(null);

  // Open the step's screen.
  useEffect(() => {
    if (!step) return;
    const want = "#" + step.route;
    if ((window.location.hash || "#/").split("?")[0] !== want) window.location.hash = step.route;
  }, [step]);

  // Keyboard: Escape skips; focus moves to the card so screen readers start there.
  useEffect(() => {
    if (!step) return;
    card.current?.focus();
    const key = (e) => e.key === "Escape" && tour.finish();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [step]);

  const box = useTargetBox(step?.target, i);
  if (!step) return null;

  const last = i === tour.STEPS.length - 1;
  const pad = 8;
  // Put the card at the bottom, unless the ringed button is in the lower part of the screen.
  const cardTop = box && box.top + box.height / 2 > window.innerHeight * 0.55;
  return (
    <div className="tour" data-testid="tour">
      {box ? (
        <div
          className="tour-ring"
          aria-hidden="true"
          style={{
            top: box.top - pad,
            left: box.left - pad,
            width: box.width + pad * 2,
            height: box.height + pad * 2,
          }}
        />
      ) : (
        <div className="tour-dim" aria-hidden="true" />
      )}
      <section
        ref={card}
        tabIndex={-1}
        className={`tour-card ${cardTop ? "top" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
      >
        <div className="tour-head">
          <span className="d-sub">
            {i + 1} of {tour.STEPS.length}
          </span>
          {!last && (
            <button className="d-link tour-skip" onClick={tour.finish}>
              Skip
            </button>
          )}
        </div>
        <div className="tour-body">
          <Mascot pose={step.pose} size={96} bounce />
          <div className="d-section g8" style={{ flex: 1, minWidth: 0 }}>
            <h2 id="tour-title" className="d-h24">
              {step.title}
            </h2>
            <p className="d-bubble" aria-live="polite">
              {step.say}
            </p>
          </div>
        </div>
        <StepExtra id={step.id} hasTarget={!!box} />
        <div className="tour-actions">
          {i > 0 && (
            <button className="d-btn ghost h52" onClick={tour.back}>
              Back
            </button>
          )}
          <button className="d-btn h52" style={{ flex: 1 }} onClick={tour.next}>
            {last ? "Let's go" : "Next"}
          </button>
        </div>
      </section>
    </div>
  );
}
