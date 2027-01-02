/**
 * Runs an async function one call at a time, in the order it was called. The swing reader needs this: every
 * video shares one pose model, which follows a single golfer from frame to frame.
 */
export function oneAtATime(fn) {
  let last = Promise.resolve();
  return (...args) => {
    const run = last.then(() => fn(...args));
    last = run.catch(() => {}); // a failed call doesn't stop the next one
    return run;
  };
}

/** Rejects with `message` when `promise` takes longer than `ms`, so a video that never loads can't hang. */
export function within(ms, promise, message) {
  let timer;
  const late = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error(message)), ms)));
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
