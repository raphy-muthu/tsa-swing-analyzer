// Hands-free ball counting: hears the club hit the ball in live sound from the microphone. It uses the same
// idea as audio.js (a strike is a very fast rise in high-frequency sound), but has to decide as the sound
// arrives. It is a helper: other bays can fool it, so the screen always has +1 and -1 buttons.

/** How hard a click must be to count, by setting. "near" is for the ball right in front of the phone. */
export const SENSITIVITY = { near: 0.12, normal: 0.05, far: 0.02 };
const GAP_MS = 2500; // nobody hits two balls in this time; echoes and the net are ignored
const OVER_NOISE = 8; // a strike stands out this much from the sound before it

export class StrikeDetector {
  /** @param {number} sampleRate @param {keyof SENSITIVITY} [level] */
  constructor(sampleRate, level = "near") {
    this.hop = Math.max(1, Math.round(sampleRate / 1000)); // 1 ms
    this.setLevel(level);
    this.last = 0; // the last sample, for the difference across chunks
    this.sum = 0;
    this.n = 0;
    this.env = 0;
    this.noise = 0.001; // slow average of the envelope
    this.ms = 0; // sound heard so far
    this.quietUntil = 0;
  }

  setLevel(level) {
    this.min = SENSITIVITY[level] ?? SENSITIVITY.near;
  }

  /** Ignore the next `ms` of sound (the app's own voice). */
  ignore(ms) {
    this.quietUntil = Math.max(this.quietUntil, this.ms + ms);
  }

  /** The app has stopped talking: listen again in `ms`. */
  hearAgain(ms) {
    this.quietUntil = this.ms + ms;
  }

  /** Feed the next samples (-1..1). Returns how many strikes were in them. */
  push(samples) {
    let strikes = 0;
    for (const x of samples) {
      const d = x - this.last; // crude high-pass, as in audio.js
      this.last = x;
      this.sum += d * d;
      if (++this.n < this.hop) continue;
      const env = Math.sqrt(this.sum / this.n);
      const rise = env - this.env;
      this.sum = this.n = 0;
      this.env = env;
      this.ms++;
      if (this.ms > 200 && this.ms >= this.quietUntil && rise > this.min && rise > OVER_NOISE * this.noise) {
        strikes++;
        this.quietUntil = this.ms + GAP_MS;
      }
      this.noise += 0.005 * (Math.min(env, 4 * this.noise + 0.001) - this.noise); // a click barely moves it
    }
    return strikes;
  }
}

/** Say the swing thought before ball `n` (0 = the first)? Often at the start, then less and less. */
export const saysThoughtBefore = (n) => n === 0 || (n & (n - 1)) === 0; // 0, 1, 2, 4, 8, 16 ...
