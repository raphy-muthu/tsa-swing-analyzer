// The stick figures on the coach page and the share card: which lines to draw, and how to fit them into a
// box. No React and no canvas in here, so sticks.test.js can test it.
import { BONES, headPt, hip, chest, place } from "./framing.js";

const NEEDED = [0, 7, 8, 11, 12, 23, 24, 31, 32];
/** Can this body be drawn? */
export const drawable = (kp) => !!kp && NEEDED.every((i) => kp[i]);

/** A body as lines [[x, y], [x, y]] plus the head {x, y, r}, in the body's own units. */
function lines(p) {
  const out = BONES.filter(([a, b]) => p[a] && p[b]).map(([a, b]) => [p[a], p[b]]);
  const c = chest(p),
    h = headPt(p);
  out.push([c, h]);
  const torso = Math.hypot(c[0] - hip(p)[0], c[1] - hip(p)[1]);
  return { lines: out, head: { x: h[0], y: h[1], r: torso * 0.2 } };
}

/**
 * You and the typical pro at one position, fitted into w x h with your feet in the same place.
 * @param {{keypoints: object, crops?: object}} s keypoints are 0..1 inside each position's photo
 * @returns {{you: object, pro: object}|null} null when the body can't be drawn
 */
export function figures(s, pro, phase, w, h) {
  if (!drawable(s.keypoints?.[phase]) || !drawable(s.keypoints?.setup)) return null;
  const c = s.crops?.[phase];
  const size = c ? [c[2] - c[0], c[3] - c[1]] : [900, 1000]; // photos are 0.9 wide per 1 tall
  const { Y, G } = place(s, pro, phase, size);
  const all = [...Y.filter(Boolean), ...G];
  const xs = all.map((p) => p[0]),
    ys = all.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min((w * 0.86) / (x1 - x0), (h * 0.84) / (y1 - y0));
  const fit = (p) => p && [w / 2 + (p[0] - (x0 + x1) / 2) * k, h * 0.96 - (y1 - p[1]) * k];
  return { you: lines(Y.map(fit)), pro: lines(G.map(fit)) };
}
