// Tempo: how long the backswing takes compared with the downswing. Shown to the golfer, never scored.
// The ratio is the port of swing/tempo.py; the rest is for the tempo tones, which only the app has.
import DATA from "./practice-data.json" with { type: "json" };

/** Tour ratios on GolfDB's labelled frames: {p15, p50, p85, n}. */
export const TOUR = DATA.tempo;

/**
 * Backswing time / downswing time, or null when a time is missing or out of order.
 * @param {Record<string, number>|undefined} eventMs event name -> ms
 */
export function ratio(eventMs, start = "takeaway") {
  const back = eventMs?.top - eventMs?.[start],
    down = eventMs?.impact - eventMs?.top;
  return back > 0 && down > 0 ? Math.round((back / down) * 100) / 100 : null;
}

/** Milliseconds from the start of the swing to each tone, for a ratio and a total swing time. */
export function toneTimes(r, totalMs) {
  return { start: 0, top: (totalMs * r) / (r + 1), impact: totalMs };
}

/**
 * Where your tempo sits next to tour players. The labels start the backswing slightly earlier than the app
 * does, so this only speaks up when the difference is clear.
 */
export function describe(r) {
  if (r == null) return null;
  if (r < TOUR.p15 - 0.5)
    return "Your backswing is quick compared with your downswing. Give it more time to finish.";
  if (r > TOUR.p85 + 0.5)
    return "Your backswing is slow compared with your downswing. Keep it moving to the top.";
  return "Your rhythm is close to tour players'.";
}
