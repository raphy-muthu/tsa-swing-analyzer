// The on-phone version of swing/pipeline.analyze_clip, from the point where pose is known:
// pose frames (+ optional audio) -> phases -> impact from sound -> 13 metrics -> urgency scores.
import { impactTimeFromAudio, soundDelayMs } from "./audio.js";
import { fillNans, isLeftHanded, mirror, missingShare } from "./data.js";
import { compute } from "./metrics.js";
import { argmin } from "./numeric.js";
import { detectPhases } from "./phases.js";
import { score } from "./scoring.js";

// Same messages as swing/pipeline.TIMING_ERRORS: a clip that misses the setup or stops at impact
// can't be measured (setup and follow-through metrics would come from the wrong frames).
export const TIMING_ERRORS = ["the video starts after the swing began", "the video stops at impact"];

/**
 * px: frames of 33 MediaPipe landmarks as [x, y] pixels ([NaN, NaN] or null when not found).
 * ts: each frame's time in ms (same clock as the audio). W, H: video size in pixels.
 * audio: optional mono samples (Float32Array, -1..1) at `sr` Hz, for impact by sound.
 * ranges: the pro reference (data/ranges.json).
 */
export function analyzePose({
  px,
  ts,
  W,
  ranges,
  audio = null,
  sr = 48000,
  distanceM = 3.5,
  avOffsetMs = 0,
}) {
  const missing = missingShare(px);
  if (missing > 0.3) return { error: "no golfer found in most frames" };
  const filled = fillNans(px);
  const lefty = isLeftHanded(filled);
  const pxm = lefty ? mirror(filled, W) : filled;

  const events = detectPhases(pxm, 0); // pose-only first pass
  let impactSource = "pose";
  if (audio) {
    const tClick = impactTimeFromAudio(audio, ts[events.impact], sr);
    if (tClick != null) {
      const tImp = tClick - soundDelayMs(distanceM) - avOffsetMs;
      events.impact = argmin(ts.map((t) => Math.abs(t - tImp)));
      impactSource = "audio";
    }
  }
  if (ts[events.top] - ts[0] < 600) return { error: TIMING_ERRORS[0] }; // no room for a whole backswing
  if (ts[ts.length - 1] - ts[events.impact] < 150) return { error: TIMING_ERRORS[1] };
  const metrics = compute(pxm, events);
  return {
    lefty,
    events,
    impact_source: impactSource,
    missing: Math.round(missing * 1000) / 1000, // share of frames with no body found
    event_ms: Object.fromEntries(Object.entries(events).map(([k, i]) => [k, Math.round(ts[i] * 10) / 10])),
    metrics,
    score: score(metrics, ranges),
  };
}
