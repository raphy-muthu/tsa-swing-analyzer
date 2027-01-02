// The tempo tones: one for the start of the swing, one for the top, one for impact, over and over with a
// pause between swings. Browser-only (Web Audio); the timing math is in engine/tempo.js.
import { toneTimes } from "./engine/tempo.js";

const REST_MS = 3000; // time to set up again
const PITCH = { start: 523, top: 659, impact: 1047 };
const KEY = "swing.tempo";
export const DEFAULT = { ratio: 3, totalMs: 1000 };

/** The ratio and speed the golfer chose last. */
export function savedTempo() {
  try {
    const t = JSON.parse(localStorage.getItem(KEY));
    return t?.ratio >= 1.5 && t.ratio <= 5 && t.totalMs >= 600 && t.totalMs <= 2500 ? t : DEFAULT;
  } catch {
    return DEFAULT;
  }
}
/** Remembers the chosen tempo in this browser. */
export function saveTempo(t) {
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    /* private mode */
  }
}

/** Plays until the returned function is called. onTone(name) runs as each tone sounds. Call from a tap. */
export function playTempo({ ratio, totalMs }, onTone = () => {}) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume?.();
  const at = toneTimes(ratio, totalMs);
  const timers = new Set();
  let next = ctx.currentTime + 0.6;
  const beep = (name, when) => {
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.frequency.value = PITCH[name];
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.5, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + (name === "impact" ? 0.22 : 0.12));
    o.connect(g).connect(ctx.destination);
    o.start(when);
    o.stop(when + 0.25);
    const t = setTimeout(
      () => {
        timers.delete(t);
        onTone(name);
      },
      Math.max(0, (when - ctx.currentTime) * 1000),
    );
    timers.add(t);
  };
  const plan = () => {
    if (next - ctx.currentTime > 1) return; // the next swing is planned less than a second ahead
    next = Math.max(next, ctx.currentTime + 0.05);
    for (const name of ["start", "top", "impact"]) beep(name, next + at[name] / 1000);
    next += (totalMs + REST_MS) / 1000;
  };
  plan();
  const loop = setInterval(plan, 200);
  return () => {
    clearInterval(loop);
    timers.forEach(clearTimeout);
    ctx.close().catch(() => {});
  };
}
