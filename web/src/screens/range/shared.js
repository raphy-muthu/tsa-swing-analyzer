// Small helpers shared by the Range screens: block groups, time estimates, ball counts, day/night theme.
import { plural } from "../../kit.jsx";

export const KIND_GROUP = {
  warmup: "WARM UP",
  hold: "DRILLS",
  drill: "DRILLS",
  feel: "DRILLS",
  check: "SWING CHECK",
  random: "PLAY",
  game: "PLAY",
  routine: "PLAY",
};
export const minutes = (balls) => Math.max(1, Math.round(balls * 0.65));
// Real length from first block opened to finish. Falls back to the estimate when there's no start
// time (sessions from before it was recorded) or the session was left open far longer than planned.
export const realMinutes = (s, balls) => {
  const est = minutes(balls);
  const real =
    s.started && s.finished ? Math.round((new Date(s.finished) - new Date(s.started)) / 60000) : NaN;
  return real >= 1 && real <= Math.max(3 * est, est + 60) ? real : est;
};
export const dose = (b, d) => (b?.balls ? plural(b.balls, "ball") : d?.dose || "");
export const rangeTheme = () => {
  try {
    return localStorage.getItem("rangeMode") === "night" ? "night" : "day";
  } catch {
    return "day";
  }
};
