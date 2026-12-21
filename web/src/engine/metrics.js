// Port of swing/metrics.compute: the 13 pose measurements at address, top and impact.
// Uses the same per-measurement code as the live camera check (livemetrics.js).
import { measure } from "../livemetrics.js";
import { METRICS, OPTIONAL } from "./scoring.js";

const FRAME_OF = { setup: "address", top: "top", impact: "impact" };

/** px: right-handed pose frames (pixels). ev: {address, top, impact} frame indices. */
export function compute(px, ev) {
  const A = px[ev.address];
  // Club-plane metrics come from the video pixels (swing/club.py), not the pose: not computed here.
  const keys = Object.entries(METRICS).filter(([key]) => !OPTIONAL.has(key));
  return Object.fromEntries(
    keys.map(([key, [, phase]]) => {
      const v = measure(key, A, px[ev[FRAME_OF[phase]]]);
      return [key, Math.round(v * 1000) / 1000];
    }),
  );
}
