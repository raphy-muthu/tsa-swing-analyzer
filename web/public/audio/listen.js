// Runs on the browser's audio thread: passes the microphone's sound to the page in small pieces, where
// engine/strikes.js listens for a ball being hit. Nothing is recorded or sent anywhere.
class Listen extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(2048);
    this.n = 0;
  }

  process([input]) {
    const x = input[0];
    if (!x) return true;
    for (let i = 0; i < x.length; i++) {
      this.buf[this.n++] = x[i];
      if (this.n === this.buf.length) {
        this.port.postMessage(this.buf.slice());
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor("listen", Listen);
