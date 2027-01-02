// The share card: a 1080 x 1350 picture of one fix, before and after, drawn on a canvas. Stick figures only,
// unless the golfer adds the photo. Browser-only; nothing is uploaded.
import { PRO_POSE } from "./engine/practice.js";
import { figures } from "./sticks.js";

const W = 1080,
  H = 1350;
const FONT = '-apple-system, "Segoe UI", Roboto, sans-serif';
const C = { bg: "#f7f6f3", card: "#fff", ink: "#161616", mute: "#5a5a5a", pro: "#7fc79a" };
const tone = (n) => (n <= 3 ? "#1e8a4c" : n <= 6 ? "#b8730f" : "#cf3a2b");

const loadImage = (src) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

function drawFigure(ctx, fig, color, width) {
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  for (const [a, b] of fig.lines) {
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(fig.head.x, fig.head.y, fig.head.r, 0, 2 * Math.PI);
  ctx.fill();
}

/** Text on as many lines as it needs, at most `max`; returns the y after the last line. */
function wrap(ctx, text, x, y, width, lineH, max = 2) {
  const words = text.split(" ");
  let line = "",
    n = 1;
  for (const w of words) {
    const more = line ? `${line} ${w}` : w;
    if (ctx.measureText(more).width > width && line && n < max) {
      ctx.fillText(line, x, y);
      y += lineH;
      line = w;
      n++;
    } else line = more;
  }
  ctx.fillText(line, x, y, width);
  return y + lineH;
}

/**
 * @param {object} o
 * @param {string} o.title the fault in words
 * @param {string} o.date
 * @param {string|null} o.drill the drill that was practiced
 * @param {string} o.phase setup, top or impact
 * @param {{label: string, urgency: number, body: object, photo: string|null}[]} o.panels one or two
 * @param {string} o.result the line under the figures
 * @param {boolean} o.photos show the photos behind the figures
 * @returns {Promise<Blob>} a PNG
 */
export async function drawCard({ title, date, drill, phase, panels, result, photos }) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.mute;
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(date, 64, 96);
  ctx.fillStyle = C.ink;
  ctx.font = `800 76px ${FONT}`;
  wrap(ctx, title, 64, 186, W - 128, 82);

  const top = 330,
    h = 660,
    gap = 32,
    w = (W - 128 - gap * (panels.length - 1)) / panels.length;
  for (const [i, p] of panels.entries()) {
    const x = 64 + i * (w + gap);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, top, w, h, 40);
    ctx.fillStyle = C.card;
    ctx.fill();
    ctx.clip();
    const img = photos && p.photo ? await loadImage(p.photo) : null;
    if (img) {
      const k = Math.min(w / img.width, h / img.height); // whole photo, never cropped
      ctx.fillStyle = C.ink;
      ctx.fillRect(x, top, w, h);
      ctx.drawImage(
        img,
        x + (w - img.width * k) / 2,
        top + (h - img.height * k) / 2,
        img.width * k,
        img.height * k,
      );
    } else {
      const fig = figures(p.body, PRO_POSE, phase, w, h - 90);
      ctx.translate(x, top + 80);
      if (fig) {
        drawFigure(ctx, fig.pro, C.pro, 12);
        drawFigure(ctx, fig.you, C.ink, 14);
      }
    }
    ctx.restore();
    ctx.font = `800 40px ${FONT}`;
    const score = String(p.urgency);
    const wide = ctx.measureText(`${p.label}  ${score}`).width + 56;
    ctx.fillStyle = C.card;
    ctx.beginPath();
    ctx.roundRect(x + 24, top + 24, wide, 68, 34);
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.fillText(p.label, x + 52, top + 72);
    ctx.fillStyle = tone(p.urgency);
    ctx.fillText(score, x + 24 + wide - 28 - ctx.measureText(score).width, top + 72);
  }

  ctx.fillStyle = C.ink;
  ctx.font = `800 52px ${FONT}`;
  let y = wrap(ctx, result, 64, 1080, W - 128, 60);
  ctx.fillStyle = C.mute;
  ctx.font = `500 36px ${FONT}`;
  if (drill) y = wrap(ctx, `Drill: ${drill}`, 64, y + 4, W - 128, 46, 1);
  ctx.fillText("Scores go from 1 (like the pros) to 10.", 64, y + 4);
  if (!photos) {
    ctx.fillStyle = C.pro;
    ctx.fillRect(64, 1270, 40, 12);
    ctx.fillStyle = C.mute;
    ctx.fillText("Typical pro", 120, 1286);
  }
  ctx.textAlign = "right";
  ctx.fillStyle = C.ink;
  ctx.font = `800 36px ${FONT}`;
  ctx.fillText("Swing Analyzer", W - 64, 1286);
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture couldn't be made."))), "image/png"),
  );
}
