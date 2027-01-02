// Tempo: your backswing-to-downswing ratio next to tour players' (TempoCard, on the Analysis tab), and the
// tempo tones to swing to (#/tempo). Never part of the scores: docs/decisions.md says why.
import { useEffect, useRef, useState } from "react";
import { Back, Screen } from "../kit.jsx";
import { Mascot } from "../Mascot.jsx";
import { describe, ratio, TOUR } from "../engine/tempo.js";
import { DEFAULT, playTempo, savedTempo, saveTempo } from "../tones.js";

const LO = 1.5,
  HI = 5.5; // the ends of the scale
const at = (r) => `${(100 * (Math.min(HI, Math.max(LO, r)) - LO)) / (HI - LO)}%`;

/** Backswing to downswing for one swing, next to the tour. Shows nothing if it wasn't measured. */
export function TempoCard({ swing }) {
  const r = ratio(swing.event_ms);
  if (r == null) return null;
  const secs = (swing.event_ms.impact - swing.event_ms.takeaway) / 1000;
  const real = secs >= 0.6 && secs <= 2; // a slow-motion copy plays slower than the swing was
  return (
    <section className="d-card d-section g14" aria-label="Tempo">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 className="d-h24">Tempo</h2>
        <b style={{ fontSize: 24, fontWeight: 800 }}>{r.toFixed(1)} to 1</b>
      </div>
      <div
        className="d-tempo"
        role="img"
        aria-label={`You ${r.toFixed(1)} to 1. Most tour players ${TOUR.p15} to ${TOUR.p85}.`}
      >
        <i className="tour" style={{ left: at(TOUR.p15), right: `calc(100% - ${at(TOUR.p85)})` }} />
        <i className="you" style={{ left: at(r) }} />
      </div>
      <p className="d-body">{describe(r)}</p>
      <p className="d-fine">
        Your backswing takes {r.toFixed(1)} times as long as your downswing
        {real ? `, ${secs.toFixed(1)} s from start to impact` : ""}. The shaded part is most tour players,
        about {TOUR.p15} to {TOUR.p85}. It is a guide and never changes your scores.
      </p>
      <a className="d-link" href="#/tempo">
        Practice with tempo tones ›
      </a>
    </section>
  );
}

const NAMES = { start: "Back", top: "Top", impact: "Hit" };

/** The tempo tones screen (#/tempo): pick a ratio and a speed, and swing to the beats. */
export default function Tempo() {
  const [t, setT] = useState(savedTempo);
  const [on, setOn] = useState(false);
  const [tone, setTone] = useState(null);
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);
  const play = (tempo) => {
    stop.current?.();
    stop.current = playTempo(tempo, setTone);
    setOn(true);
  };
  const toggle = () => {
    if (!on) return play(t);
    stop.current?.();
    stop.current = null;
    setOn(false);
    setTone(null);
  };
  const change = (part) => {
    const next = { ...t, ...part };
    setT(next);
    saveTempo(next);
    if (on) play(next);
  };
  return (
    <Screen
      className="top56"
      pinned={
        <button className="d-btn" onClick={toggle}>
          {on ? "Stop" : "Play the tones"}
        </button>
      }
    >
      <div className="d-head">
        <Back label="Back" />
        <h1 className="d-title">Tempo tones</h1>
      </div>
      <Mascot
        pose="stopwatch"
        size={96}
        say="Start back on the first tone, be at the top on the second, and hit on the third."
      />
      <div className="d-tones" aria-hidden="true">
        {Object.entries(NAMES).map(([k, l]) => (
          <span key={k} className={tone === k ? "on" : ""}>
            {l}
          </span>
        ))}
      </div>
      <label className="d-section g8">
        <span style={{ display: "flex", justifyContent: "space-between" }}>
          <b>Backswing to downswing</b>
          <b>{t.ratio.toFixed(1)} to 1</b>
        </span>
        <input
          type="range"
          className="s3-range"
          min="2"
          max="4.5"
          step="0.1"
          value={t.ratio}
          onChange={(e) => change({ ratio: Number(e.target.value) })}
        />
      </label>
      <label className="d-section g8">
        <span style={{ display: "flex", justifyContent: "space-between" }}>
          <b>Swing time</b>
          <b>{(t.totalMs / 1000).toFixed(1)} s</b>
        </span>
        <input
          type="range"
          className="s3-range"
          min="800"
          max="2000"
          step="100"
          value={t.totalMs}
          onChange={(e) => change({ totalMs: Number(e.target.value) })}
        />
      </label>
      <p className="d-fine">
        Start slow, without a ball. {DEFAULT.ratio} to 1 is a common goal, and the middle tour player here is{" "}
        {TOUR.p50} to 1.
      </p>
    </Screen>
  );
}
