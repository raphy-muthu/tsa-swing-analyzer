// What went wrong with a video, in words that say what to do about it. The engine's messages
// (swing/pipeline.py, engine/analyze.js, local/server.js, routes/uploads.py) are short reasons; this turns
// each one into advice. Anything it doesn't know gets the general advice.
const KNOWN = [
  [
    /stopped when the page closed|analysis stopped/i,
    "The reading stopped",
    "Keep this page open while your swings are read. Then try the same videos again.",
  ],
  [/no golfer/i, "No golfer found", "Film from behind, with your whole body in the picture, in good light."],
  [
    /starts after the swing began/i,
    "The video starts too late",
    "Start recording before you set up, so your setup is in the video too.",
  ],
  [/stops at impact/i, "The video stops too early", "Keep recording until you hold your finish."],
  [
    /file type|no videos to read|couldn't read this clip|moov atom|cannot open/i,
    "This video can't be opened",
    "Use an .mp4 or .mov video from your phone's camera. If it is one, film a new swing.",
  ],
  [/pose model/i, "The swing reader didn't load", "Check your internet connection, then try again."],
  [/see the club/i, "The club wasn't clear", "Film in good light, with the whole club in the picture."],
];
const GENERAL = "Keep your whole body and the club in frame, from before you set up until after your finish.";

/**
 * @param {string|null|undefined} error the engine's message
 * @returns {{title: string|null, text: string}} title: null when the reason isn't known
 */
export function readProblem(error) {
  const found = KNOWN.filter(([re]) => re.test(error || ""));
  if (!found.length) return { title: null, text: GENERAL };
  // two videos can fail for two reasons: one title, both pieces of advice
  return { title: found.length === 1 ? found[0][1] : null, text: found.map(([, , t]) => t).join(" ") };
}
