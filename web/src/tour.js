// The first-visit tutorial: its steps, and a small store that says which step is open.
// Tour.jsx draws it; this file has no React in it, so tour.test.js can test it with node --test.
//
// Each step names the screen it shows (route), the element it points at (target: a data-tour
// attribute, or null), Dimple's pose, and what Dimple says (25 words or fewer).

export const STEPS = [
  {
    id: "welcome",
    route: "/",
    target: null,
    pose: "wave",
    title: "Hi, I'm Dimple!",
    say: "Film your swing and I'll find the one thing to fix first, then coach you through a bucket of balls.",
  },
  {
    id: "film",
    route: "/",
    target: null,
    pose: "film",
    title: "Film from behind",
    say: "Lean your phone on your bag, behind your hands, at hip height. Aim it down the target line.",
  },
  {
    id: "upload",
    route: "/range",
    target: "film",
    pose: "point",
    title: "Add your swings",
    say: 'On the Range tab, tap "Film 1 or 2 swings". You can also pick videos you already have.',
  },
  {
    id: "read",
    route: "/",
    target: "score",
    pose: "point",
    title: "Read your scores",
    say: "1 to 3 is like the pros. 4 to 6 is worth a look. 7 to 10 is the place to start.",
  },
  {
    id: "practice",
    route: "/",
    target: "practice",
    pose: "swing",
    title: "Fix one thing at a time",
    say: "Your range session works on one fault only, from slow drills up to full swings at real targets.",
  },
  {
    id: "check",
    route: "/",
    target: null,
    pose: "thumbs-up",
    title: "The swing check",
    say: "Halfway through, film one swing. I measure the fix and change the rest of the session to match.",
  },
  {
    id: "done",
    route: "/",
    target: null,
    pose: "celebrate",
    title: "You're ready!",
    say: "Film your first swing when you're at the range. You can replay this tour from the Progress tab.",
  },
];

/** Words in a speech bubble, for the 25-word rule. */
export const wordCount = (s) => s.trim().split(/\s+/).length;

// ---------------------------------------------------------------- "seen it" flag in the browser
const FIRST = "swing.firstRunDone"; // the same key the old first-run pages used
const storage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // private mode can refuse localStorage
  }
};

/** True once the tour was finished or skipped. With no localStorage, counts as seen (never nags). */
export function firstRunDone() {
  const s = storage();
  if (!s) return true;
  try {
    return !!s.getItem(FIRST);
  } catch {
    return true;
  }
}

/** Remember that the tour was seen. */
export function markFirstRun() {
  try {
    storage()?.setItem(FIRST, "1");
  } catch {
    /* private mode */
  }
}

// ---------------------------------------------------------------- which step is open
let step = -1; // -1 = closed
const listeners = new Set();
const emit = () => listeners.forEach((f) => f());

/** Subscribe to changes (for React's useSyncExternalStore). Returns the unsubscribe function. */
export function subscribe(f) {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** The open step's index, or -1 when the tour is closed. */
export const current = () => step;

/** Open the tour at the first step (the "Replay tour" button uses this too). */
export function start() {
  step = 0;
  emit();
}

/** Open the tour only if this browser has never seen it. Returns true if it opened. */
export function startIfNew() {
  if (step >= 0 || firstRunDone()) return false;
  start();
  return true;
}

/** Next step; past the last step the tour closes and is marked seen. */
export function next() {
  if (step < 0) return;
  if (step >= STEPS.length - 1) return finish();
  step += 1;
  emit();
}

/** Previous step (does nothing on the first step). */
export function back() {
  if (step > 0) {
    step -= 1;
    emit();
  }
}

/** Close the tour and mark it seen. "Skip" and "Done" both end here. */
export function finish() {
  step = -1;
  markFirstRun();
  emit();
}
