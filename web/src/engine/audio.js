// Port of the impact-by-sound code in swing/video.py. A club hitting a ball is a click:
// nearly all its energy is high frequency and it starts within a millisecond.
import { median, percentile } from "./numeric.js";

export const SPEED_OF_SOUND = 343.0;   // m/s
export const soundDelayMs = (distanceM) => (1000 * distanceM) / SPEED_OF_SOUND;

/** Candidate clicks as [timeMs, strength], strongest first. audio: mono samples in -1..1. */
export function onsets(audio, sr = 48000, hopMs = 1.0) {
  const hop = Math.floor((sr * hopMs) / 1000);
  const n = Math.floor(audio.length / hop);
  const env = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let i = j * hop; i < (j + 1) * hop; i++) {
      const d = i === 0 ? 0 : audio[i] - audio[i - 1];      // crude high-pass: first difference
      s += d * d;
    }
    env[j] = Math.sqrt(s / hop);
  }
  const rise = Array.from(env, (v, j) => Math.max(0, j ? v - env[j - 1] : 0));
  const med = median(rise);
  const thr = med + 8 * (percentile(rise, 90) - med + 1e-9);
  const peaks = [];
  for (let i = 1; i < n - 1; i++) if (rise[i] > thr && rise[i] >= rise[i - 1] && rise[i] >= rise[i + 1]) peaks.push(i);
  peaks.sort((a, b) => rise[b] - rise[a]);
  return peaks.map((i) => [i * hopMs, rise[i]]);
}

/** Impact with no pose to go on: the earliest click at least 40% as strong as the loudest
 *  (a ball hitting a simulator screen is a later, sometimes louder, click). */
export function firstStrongClick(audio, sr = 48000) {
  const c = onsets(audio, sr);
  if (!c.length) return null;
  const top = Math.max(...c.map(([, s]) => s));
  return Math.min(...c.filter(([, s]) => s >= 0.4 * top).map(([t]) => t));
}

/** Impact = the EARLIEST strong click within 250 ms of where pose thinks impact is. */
export function impactTimeFromAudio(audio, nearMs, sr = 48000, windowMs = 250) {
  const c = onsets(audio, sr).filter(([t]) => Math.abs(t - nearMs) <= windowMs);
  if (!c.length) return null;
  const top = Math.max(...c.map(([, s]) => s));
  return Math.min(...c.filter(([, s]) => s >= 0.4 * top).map(([t]) => t));
}
