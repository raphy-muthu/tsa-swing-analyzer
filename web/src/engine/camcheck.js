// The camera position check: looks at the live pose while the golfer sets up, and says what to move.
// SwingCam.jsx shows the answer. No camera code here, so node --test can check every case.
import { ANGLE_OK, ankleGap } from "./confidence.js";

export const TIPS = {
  nobody: "Stand where the camera can see you",
  feet: "Step back to fit your feet",
  head: "Tilt the phone up to fit your head",
  far: "Move the phone closer",
  room: "Step back: leave room above your head",
  side: "Aim the phone so you're in the middle",
  front: "Move the phone behind your hands",
  back: "Move the phone toward the ball side",
};

const SEEN = 0.5; // landmark visibility to count as in frame
const EDGE = 0.02; // a point this close to the edge is about to leave the picture
const MIN_TORSO = 0.07; // torso as a share of the picture's height: smaller loses detail
const HEAD_ROOM = 0.6; // torso lengths above the nose, for the hands at the top of the swing
const SIDE_ROOM = [0.2, 0.8]; // where the hips may be across the picture

/** Can the camera see this point? */
const sees = (q) =>
  !!q && (q.visibility ?? 1) > SEEN && q.x > EDGE && q.x < 1 - EDGE && q.y > EDGE && q.y < 1 - EDGE;

/**
 * What to fix about the camera position, most important first.
 * @param {{x: number, y: number, visibility?: number}[]|null} p 33 landmarks as a share of the picture
 * @param {number} width picture size in pixels
 * @param {number} height
 * @returns {{tip: string|null, usable: boolean}} tip: a key of TIPS, or null when the spot is good.
 *   usable: the whole body is in view, so a swing can be measured even if the spot isn't ideal.
 */
export function checkCamera(p, width, height) {
  if (!p || !sees(p[11]) || !sees(p[12])) return { tip: "nobody", usable: false };
  if (!sees(p[0])) return { tip: "head", usable: false };
  if (!sees(p[27]) && !sees(p[28])) return { tip: "feet", usable: false };
  const got = ankleGap(
    p.map((q) => [q.x, q.y]),
    width,
    height,
  );
  if (!got) return { tip: null, usable: true };
  const torso = got.torso / height;
  const hips = (p[23].x + p[24].x) / 2;
  let tip = null;
  if (torso < MIN_TORSO) tip = "far";
  else if (p[0].y < HEAD_ROOM * torso) tip = "room";
  else if (hips < SIDE_ROOM[0] || hips > SIDE_ROOM[1]) tip = "side";
  else if (got.gap > ANGLE_OK[1]) tip = "front";
  else if (got.gap < ANGLE_OK[0]) tip = "back";
  return { tip, usable: true };
}

/**
 * Holds a tip back until it has been the same for `ms`, so the words don't flicker while the golfer moves.
 * @returns {(tip: string|null, now: number) => string|null} the tip to show
 */
export function steady(ms = 600) {
  let shown = null,
    next = null,
    since = 0;
  return (tip, now) => {
    if (tip !== next) {
      next = tip;
      since = now;
    }
    if (now - since >= ms) shown = next;
    return shown;
  };
}
