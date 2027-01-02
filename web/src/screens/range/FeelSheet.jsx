// Feel sheet: one optional "How did that feel?" answer after each block.
import { useEffect, useRef, useState } from "react";
import { plural } from "../../kit.jsx";
import { Icon } from "../../icons.jsx";
import { rangeTheme } from "./shared.js";

export const GRAD = {
  day: [
    [0.55, 0.21, 27],
    [0.56, 0.14, 62],
    [0.45, 0.14, 150],
  ],
  night: [
    [0.72, 0.17, 28],
    [0.83, 0.13, 80],
    [0.64, 0.16, 150],
  ],
};
/** The slider knob's colour, red to green. frac: 0 to 1; theme: "day" or "night". */
export function knobColor(frac, theme) {
  const S = GRAD[theme];
  const half = frac < 0.38,
    k = half ? frac / 0.38 : Math.min(1, (frac - 0.38) / 0.34),
    a = half ? S[0] : S[1],
    b = half ? S[1] : S[2];
  const m = (i) => (a[i] + (b[i] - a[i]) * k).toFixed(3);
  return `oklch(${m(0)} ${m(1)} ${m(2)})`;
}

const AUTO_MS = 12000;

/** auto: hands-free mode counted the last ball, so go on by itself unless the golfer touches the sheet. */
export function FeelSheet({ done, next, onClose, onNext, auto = false }) {
  const theme = rangeTheme();
  const [v, setV] = useState(null);
  const [sliding, setSliding] = useState(false);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [busy, setBusy] = useState(false);
  const raf = useRef(0),
    startY = useRef(null),
    wheel = useRef(0),
    wt = useRef(0);
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      clearTimeout(wt.current);
    },
    [],
  );
  const [waiting, setWaiting] = useState(auto);
  const go = useRef(null);
  go.current = () => {
    setBusy(true);
    onNext(null).catch(() => setBusy(false));
  };
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setTimeout(() => go.current(), AUTO_MS);
    return () => clearTimeout(t);
  }, [waiting]);
  const close = () => {
    if (closing) return;
    startY.current = null;
    setClosing(true);
    setTimeout(onClose, 260);
  };
  // Keyboard and screen readers start in the sheet, and Escape goes back to the drill.
  const sheet = useRef(null);
  useEffect(() => sheet.current?.focus(), []);
  const settle = () => {
    if (v == null) return;
    cancelAnimationFrame(raf.current);
    const from = v,
      to = Math.round(v),
      t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 160),
        e = 1 - Math.pow(1 - k, 3);
      setV(from + (to - from) * e);
      setSliding(k < 1);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const frac = v == null ? 0.5 : (v - 1) / 9;
  const shown = v == null ? null : Math.round(v);
  const fade = Math.max(0, 1 - dragY / 320);
  const night = theme === "night";
  return (
    <div
      onPointerDownCapture={() => setWaiting(false)}
      onKeyDownCapture={() => setWaiting(false)}
      className={`d-sheetwrap ${night ? "d-range night" : ""}`}
      style={night ? { padding: 0, background: "transparent" } : undefined}
    >
      <button
        className={`d-scrim no-press ${closing ? "ms-out" : "ms-in"}`}
        onClick={close}
        aria-label="Back to the drill"
        style={{
          background: night
            ? `rgba(255,255,255,${(0.35 * fade).toFixed(2)})`
            : `rgba(246,244,238,${(0.6 * fade).toFixed(2)})`,
          backdropFilter: `blur(${(14 * fade).toFixed(1)}px)`,
          WebkitBackdropFilter: `blur(${(14 * fade).toFixed(1)}px)`,
        }}
      />
      <div
        className={closing ? "ms-down" : "ms-up"}
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      >
        <div
          className="d-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="feel-q"
          ref={sheet}
          tabIndex={-1}
          onKeyDown={(e) => e.key === "Escape" && close()}
          style={{ transform: `translateY(${dragY}px)`, outline: "none" }}
          onPointerDown={(e) => {
            if (["INPUT", "BUTTON", "LABEL"].includes(e.target.tagName) || e.target.closest("button")) return;
            startY.current = e.clientY;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (startY.current != null) setDragY(Math.max(0, e.clientY - startY.current));
          }}
          onPointerUp={() => {
            if (startY.current == null) return;
            if (dragY > 220) close();
            else {
              startY.current = null;
              setDragY(0);
            }
          }}
          onPointerCancel={() => {
            startY.current = null;
            setDragY(0);
          }}
          onWheel={(e) => {
            if (e.deltaY >= 0) return;
            wheel.current += -e.deltaY;
            setDragY(Math.min(320, wheel.current));
            clearTimeout(wt.current);
            if (wheel.current > 220) close();
            else
              wt.current = setTimeout(() => {
                wheel.current = 0;
                setDragY(0);
              }, 180);
          }}
        >
          <div className="d-grab" aria-hidden="true">
            <i />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <button className="back" onClick={close}>
              <Icon name="back" />
              Back to drill
            </button>
            <span style={{ fontSize: 15, fontWeight: 800, color: "var(--mute)" }}>{done}</span>
          </div>
          <label
            id="feel-q"
            htmlFor="feel-slider"
            style={{ fontSize: 34, fontWeight: 800, letterSpacing: "-0.02em" }}
          >
            How did that feel?
          </label>
          <div className="d-section" style={{ gap: 6, marginTop: -10 }}>
            <div style={{ position: "relative", height: 48 }} aria-hidden="true">
              <span
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: `calc(17px + (100% - 34px) * ${frac.toFixed(4)})`,
                  transform: `translateX(-50%) scale(${sliding ? 1.12 : 1})`,
                  transformOrigin: "50% 100%",
                  transition: "transform .12s ease-out",
                  fontSize: 44,
                  fontWeight: 800,
                  lineHeight: 1,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {shown ?? "–"}
              </span>
            </div>
            <input
              id="feel-slider"
              className="feel-range"
              type="range"
              min="1"
              max="10"
              step="0.01"
              value={v ?? 5.5}
              style={{
                "--grad": `linear-gradient(to right, var(--bad) 0%, var(--warn) 38%, oklch(${night ? "0.64 0.16" : "0.45 0.14"} 150) 72%)`,
                "--knob": v == null ? "var(--line)" : knobColor(frac, theme),
                "--pct": v == null ? "0%" : `${(((17 + 308 * frac) / 342) * 100).toFixed(2)}%`,
              }}
              onInput={(e) => {
                cancelAnimationFrame(raf.current);
                setV(Number(e.target.value));
                setSliding(true);
              }}
              onChange={(e) => {
                setV(Number(e.target.value));
              }}
              onPointerUp={settle}
              onKeyUp={settle}
              onTouchEnd={settle}
              aria-valuetext={shown == null ? "Not answered" : `${shown} out of 10`}
            />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "0 10px",
                fontSize: 17,
                fontWeight: 800,
                color: "var(--mute)",
              }}
            >
              <span>1</span>
              <span>10</span>
            </div>
          </div>
          <button
            className="d-btn"
            disabled={busy}
            style={{ height: 68, fontSize: 24 }}
            onClick={() => {
              setBusy(true);
              onNext(shown).catch(() => setBusy(false));
            }}
          >
            {v == null ? "Skip, next block" : "Next block"}
          </button>
          {next && (
            <span style={{ marginTop: -8, textAlign: "center", fontSize: 15, color: "var(--mute)" }}>
              {waiting ? "Going on by itself. Next:" : "Next:"}{" "}
              {next.kind === "check"
                ? "Swing check, one swing"
                : `${next.title}${next.balls ? `, ${plural(next.balls, "ball")}` : ""}`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
