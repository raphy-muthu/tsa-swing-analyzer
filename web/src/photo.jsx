import { useEffect, useState } from "react";
import { api } from "./api.js";

// Your swing photo at one position with three line layers on top: You (white), You at address
// (white dashed) and a typical pro (green, the median of the GolfDB pros, scaled to you and standing
// on your feet). With a measurement, its own marks (dots, plumb lines, an arrow) are drawn too, each
// in the layer it belongs to. The photo is never cropped: the frame takes the photo's own shape and
// the lines are drawn in the photo's pixel space.
//
// Keypoints are 0..1 inside each phase's crop. With crop boxes (sessions analyzed after Nov 14)
// address and impact line up exactly; older sessions are lined up by the feet.

export const PHASE_OF = {
  hip_bend: "setup",
  knee_bend: "setup",
  hip_depth: "setup",
  chest_over_toes: "setup",
  hand_reach: "setup",
  hand_height: "setup",
  spine_change_top: "top",
  trail_elbow_top: "top",
  trail_knee_change_top: "top",
  early_extension: "impact",
  spine_change_impact: "impact",
  head_rise_impact: "impact",
  head_toward_ball_impact: "impact",
  club_plane_back: "plane_back",
  club_plane_down: "plane_down",
};
// the plane photos are the hands-at-hip-height frames; swings analyzed before them fall back to top/impact
const FALLBACK = { plane_back: "top", plane_down: "impact" };
const PRO_EVENT = {
  setup: "address",
  top: "top",
  impact: "impact",
  plane_back: "mid_backswing",
  plane_down: "mid_downswing",
};
const BONES = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 31],
  [28, 32],
  [27, 29],
  [28, 30],
];
const SWAP = [
  [11, 12],
  [13, 14],
  [15, 16],
  [17, 18],
  [19, 20],
  [21, 22],
  [23, 24],
  [25, 26],
  [27, 28],
  [29, 30],
  [31, 32],
  [1, 4],
  [2, 5],
  [3, 6],
  [7, 8],
  [9, 10],
];
const mid = (p, a, b) => [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2];
const hip = (p) => mid(p, 23, 24),
  chest = (p) => mid(p, 11, 12),
  toes = (p) => mid(p, 31, 32),
  hands = (p) => mid(p, 15, 16),
  ankles = (p) => mid(p, 27, 28);
const headPt = (p) => [(p[7][0] + p[8][0]) * 0.3 + p[0][0] * 0.4, (p[7][1] + p[8][1]) * 0.3 + p[0][1] * 0.4];
const ok = (p) => p && [0, 11, 12, 23, 24, 31, 32].every((i) => p[i]);

let PRO = null; // pro poses, fetched once
const proPose = () => (PRO ? Promise.resolve(PRO) : api.proPose().then((p) => (PRO = p)));

const LAYERS = [
  { key: "you", label: "You", legend: "You" },
  { key: "addr", label: "Address", legend: "At address" },
  { key: "pro", label: "Pro", legend: "Pro" },
];

// session: a session name, or data: {name, images, keypoints, crops} already in hand.
// phase: setup | top | impact (or from the metric). toggles: show the layer buttons. legend: the
// small legend instead. link: a href for "Replay ›" (the Analysis tab).
export default function Photo({
  session,
  data,
  phase,
  metric,
  marks = true,
  toggles = true,
  legend = false,
  link,
  alt,
  maxH,
}) {
  const [s, setS] = useState(data || null);
  const [pro, setPro] = useState(PRO);
  const [sized, setSized] = useState(null);
  const want = phase || PHASE_OF[metric] || "impact";
  const ph = s && !s.images?.[want] && FALLBACK[want] ? FALLBACK[want] : want;
  const [on, setOn] = useState({ you: true, addr: ph !== "setup", pro: true });
  useEffect(() => setOn((o) => ({ ...o, addr: ph !== "setup" })), [ph]);
  useEffect(() => {
    let alive = true;
    Promise.all([data ? Promise.resolve(data) : api.session(session), proPose()])
      .then(([d, p]) => {
        if (alive) {
          setS(d);
          setPro(p);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [session, data]);
  const file = s?.images?.[ph];
  const src = file ? api.image(s.name, file) : null;
  const size = sized && sized.src === src ? sized.wh : null; // natural size of the image now shown
  const measure = (img) => {
    if (img && img.naturalWidth) setSized({ src, wh: [img.naturalWidth, img.naturalHeight] });
  };
  const ready = s && pro && size && ok(s.keypoints?.[ph]) && ok(s.keypoints?.setup);
  const layers = LAYERS.filter((l) => !(l.key === "addr" && ph === "setup"));
  const word = {
    setup: "setup",
    top: "the top",
    impact: "impact",
    plane_back: "halfway back",
    plane_down: "halfway down",
  }[ph];

  return (
    <figure className="d-photo">
      <div
        className="d-frame"
        style={{
          aspectRatio: size ? `${size[0]} / ${size[1]}` : "9 / 10",
          ...(maxH && size
            ? { width: `min(100%, ${Math.round((maxH * size[0]) / size[1])}px)`, alignSelf: "center" }
            : {}),
        }}
      >
        {src && (
          <img
            src={src}
            alt={alt || `Your swing at ${word}`}
            ref={(el) => el?.complete && !size && measure(el)}
            onLoad={(e) => measure(e.target)}
          />
        )}
        {ready && (
          <Lines
            s={s}
            pro={pro}
            phase={ph}
            metric={marks && ph === want ? metric : null}
            size={size}
            on={on}
          />
        )}
      </div>
      {toggles && (
        <div className="d-layers-row">
          <div className="d-layers" role="group" aria-label="Show lines">
            {layers.map((l) => (
              <button
                key={l.key}
                className="d-layer"
                aria-pressed={on[l.key]}
                onClick={() => setOn({ ...on, [l.key]: !on[l.key] })}
              >
                <i className={l.key} />
                {l.label}
              </button>
            ))}
          </div>
          {link && (
            <a className="d-link" href={link} style={{ flex: "none", alignSelf: "auto" }}>
              Replay ›
            </a>
          )}
        </div>
      )}
      {legend && (
        <div className="d-legend" style={{ marginTop: 0 }}>
          {layers.map((l) => (
            <span key={l.key}>
              <i className={l.key} />
              {l.legend}
            </span>
          ))}
        </div>
      )}
    </figure>
  );
}

function Lines({ s, pro, phase, metric, size, on }) {
  const [W, H] = size;
  const px = (k) => k.map((q) => (q ? [q[0] * W, q[1] * H] : null));
  const Y = px(s.keypoints[phase]);
  let YA = px(s.keypoints.setup); // your address pose, mapped into this phase's picture
  if (phase !== "setup") {
    const c = s.crops;
    if (c?.setup && c?.[phase]) {
      const [ax0, ay0, ax1, ay1] = c.setup,
        [bx0, by0, , by1] = c[phase];
      const sc = H / (by1 - by0);
      YA = s.keypoints.setup.map((q) =>
        q ? [(ax0 + q[0] * (ax1 - ax0) - bx0) * sc, (ay0 + q[1] * (ay1 - ay0) - by0) * sc] : null,
      );
    } else {
      // older sessions: line up by the feet, scaled by the trail shin
      const shin = (p) => Math.hypot(p[26][0] - p[28][0], p[26][1] - p[28][1]);
      const k = shin(Y) / shin(YA),
        fa = toes(YA),
        fb = toes(Y);
      YA = YA.map((q) => (q ? [(q[0] - fa[0]) * k + fb[0], (q[1] - fa[1]) * k + fb[1]] : null));
    }
  }
  // the typical pro at this phase, scaled by your head-to-toe height at address, standing on your feet
  const lefty = YA[0][0] < hip(YA)[0];
  const prep = (p) => {
    let q = p.map((x) => [lefty ? -x[0] : x[0], x[1]]);
    if (lefty) {
      q = q.slice();
      SWAP.forEach(([a, b]) => {
        [q[a], q[b]] = [q[b], q[a]];
      });
    }
    return q;
  };
  const PA = prep(pro.address),
    PE = prep(pro[PRO_EVENT[phase]]);
  const k = (toes(YA)[1] - headPt(YA)[1]) / (toes(PA)[1] - headPt(PA)[1]);
  const t0 = toes(PE),
    t1 = toes(Y);
  const G = PE.map((q) => [(q[0] - t0[0]) * k + t1[0], (q[1] - t0[1]) * k + t1[1]]);

  const u = H / 900; // stroke unit (frames are about 900 tall)
  const ground = Math.max(Y[31][1], Y[32][1]) + 6 * u;
  const YOU = "#f5b14a",
    PROC = "#6ee7a8",
    ADDR = "rgba(255,255,255,.85)",
    WHITE = "#fff";
  const L = (a, b, c, w = 4, dash, key) => (
    <line
      key={key}
      x1={a[0]}
      y1={a[1]}
      x2={b[0]}
      y2={b[1]}
      stroke={c}
      strokeWidth={w * u}
      strokeDasharray={dash ? `${dash[0] * u} ${dash[1] * u}` : undefined}
      strokeLinecap="round"
    />
  );
  const D = (p, c, r = 8, key) => (
    <circle key={key} cx={p[0]} cy={p[1]} r={r * u} fill={c} stroke="#111" strokeWidth={2 * u} />
  );
  const ext = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const arrow = (a, b, key) => {
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]),
      len = 16 * u,
      wd = 9 * u;
    const tip = [b[0] + Math.cos(ang) * len * 0.6, b[1] + Math.sin(ang) * len * 0.6];
    const back = [tip[0] - Math.cos(ang) * len, tip[1] - Math.sin(ang) * len];
    const nx = -Math.sin(ang) * wd,
      ny = Math.cos(ang) * wd;
    return (
      <g key={key}>
        {L(a, b, YOU, 5)}
        <path
          d={`M${back[0] + nx} ${back[1] + ny} L${tip[0]} ${tip[1]} L${back[0] - nx} ${back[1] - ny} Z`}
          fill={YOU}
        />
      </g>
    );
  };
  const skel = (p, c, w, dash, op) => (
    <g
      stroke={c}
      strokeWidth={w * u}
      strokeLinecap="round"
      fill="none"
      opacity={op}
      strokeDasharray={dash ? `${dash[0] * u} ${dash[1] * u}` : undefined}
    >
      {BONES.map(
        ([a, b]) =>
          p[a] && p[b] && <line key={`${a}-${b}`} x1={p[a][0]} y1={p[a][1]} x2={p[b][0]} y2={p[b][1]} />,
      )}
      {p[0] && (
        <circle
          cx={headPt(p)[0]}
          cy={headPt(p)[1]}
          r={Math.hypot(chest(p)[0] - hip(p)[0], chest(p)[1] - hip(p)[1]) * 0.15}
        />
      )}
    </g>
  );
  const vert = (x, y0, y1, c, key) => L([x, y0], [x, y1], c, 3, [6, 8], key);
  const horiz = (y, x0, x1, c, key) => L([x0, y], [x1, y], c, 3, [6, 8], key);

  // each measurement's marks, by layer
  const m = { you: [], addr: [], pro: [] };
  switch (metric) {
    case "hip_bend":
      m.pro = [L(hip(G), ext(hip(G), chest(G), 1.35), PROC, 6, null, 1)];
      m.you = [L(hip(Y), ext(hip(Y), chest(Y), 1.35), YOU, 6, null, 2), D(hip(Y), YOU, 8, 3)];
      break;
    case "knee_bend":
      m.pro = [L(G[24], G[26], PROC, 7, null, 1), L(G[26], G[28], PROC, 7, null, 2)];
      m.you = [L(Y[24], Y[26], YOU, 7, null, 3), L(Y[26], Y[28], YOU, 7, null, 4), D(Y[26], YOU, 9, 5)];
      break;
    case "hip_depth":
      m.you = [
        vert(ankles(Y)[0], hip(Y)[1] - 40 * u, ground, WHITE, 1),
        L(hip(Y), [ankles(Y)[0], hip(Y)[1]], YOU, 5, null, 2),
        D(hip(Y), YOU, 9, 4),
      ];
      m.pro = [D(hip(G), PROC, 9, 3)];
      break;
    case "chest_over_toes":
      m.pro = [vert(chest(G)[0], chest(G)[1], ground, PROC, 1), D(chest(G), PROC, 8, 3)];
      m.you = [
        vert(chest(Y)[0], chest(Y)[1], ground, YOU, 2),
        D(chest(Y), YOU, 8, 4),
        D([toes(Y)[0], ground], WHITE, 8, 5),
      ];
      break;
    case "hand_reach":
      m.you = [
        vert(chest(Y)[0], chest(Y)[1], hands(Y)[1] + 40 * u, WHITE, 1),
        L([chest(Y)[0], hands(Y)[1]], hands(Y), YOU, 5, null, 2),
        D(hands(Y), YOU, 9, 4),
      ];
      m.pro = [D(hands(G), PROC, 9, 3)];
      break;
    case "hand_height":
      m.you = [horiz(hip(Y)[1], hip(Y)[0] - 60 * u, hands(Y)[0] + 80 * u, WHITE, 1), D(hands(Y), YOU, 9, 3)];
      m.pro = [D(hands(G), PROC, 9, 2)];
      break;
    case "spine_change_top":
    case "spine_change_impact":
      m.addr = [L(hip(YA), ext(hip(YA), chest(YA), 1.35), ADDR, 4, [6, 8], 1)];
      m.pro = [L(hip(G), ext(hip(G), chest(G), 1.35), PROC, 6, null, 2)];
      m.you = [L(hip(Y), ext(hip(Y), chest(Y), 1.35), YOU, 6, null, 3)];
      break;
    case "trail_elbow_top":
      m.you = [horiz(Y[12][1], Y[12][0] - 120 * u, Y[12][0] + 80 * u, WHITE, 1), D(Y[14], YOU, 10, 3)];
      m.pro = [D(G[14], PROC, 9, 2)];
      break;
    case "trail_knee_change_top":
      m.addr = [L(YA[24], YA[26], ADDR, 6, [6, 8], 1), L(YA[26], YA[28], ADDR, 6, [6, 8], 2)];
      m.you = [L(Y[24], Y[26], YOU, 7, null, 3), L(Y[26], Y[28], YOU, 7, null, 4), D(Y[26], YOU, 9, 5)];
      break;
    case "early_extension":
      m.addr = [vert(hip(YA)[0], hip(YA)[1] - 120 * u, ground, ADDR, 1)];
      m.pro = [D(hip(G), PROC, 9, 2)];
      m.you = [
        D(hip(Y), YOU, 10, 3),
        arrow([hip(YA)[0], hip(Y)[1] + 30 * u], [hip(Y)[0], hip(Y)[1] + 30 * u], 4),
      ];
      break;
    case "head_rise_impact":
      m.addr = [horiz(headPt(YA)[1], headPt(YA)[0] - 90 * u, headPt(YA)[0] + 90 * u, ADDR, 1)];
      m.pro = [D(headPt(G), PROC, 9, 2)];
      m.you = [
        D(headPt(Y), YOU, 10, 3),
        arrow([headPt(Y)[0] + 60 * u, headPt(YA)[1]], [headPt(Y)[0] + 60 * u, headPt(Y)[1]], 4),
      ];
      break;
    case "head_toward_ball_impact":
      m.addr = [vert(headPt(YA)[0], headPt(YA)[1] - 70 * u, headPt(YA)[1] + 90 * u, ADDR, 1)];
      m.pro = [D(headPt(G), PROC, 9, 2)];
      m.you = [
        D(headPt(Y), YOU, 10, 3),
        arrow([headPt(YA)[0], headPt(Y)[1] - 50 * u], [headPt(Y)[0], headPt(Y)[1] - 50 * u], 4),
      ];
      break;
    case "club_plane_back":
    case "club_plane_down": {
      // in this photo's pixels: clip pixels -> crop -> picture
      const c = s.crops?.[phase],
        pl = s.plane,
        chk = pl?.[phase === "plane_back" ? "back" : "down"];
      if (!c || !pl?.ball || !chk) break;
      const sc = H / (c[3] - c[1]),
        P = (q) => [(q[0] - c[0]) * sc, (q[1] - c[1]) * sc];
      const ball = P(pl.ball),
        grip = P(chk.p0),
        dir = chk.u; // dir: hands -> clubhead
      const far = (p, d, n) => [p[0] + d[0] * n, p[1] + d[1] * n];
      const big = 4 * Math.max(W, H);
      const a0 = P(pl.address.p0),
        ad = pl.address.u; // the address shaft: the plane
      m.addr = [L(far(a0, ad, -big), far(a0, ad, big), ADDR, 3, [6, 8], 1)];
      m.pro = [L(grip, ext(grip, ball, 1.15), PROC, 6, null, 2)]; // on plane: the butt points at the ball
      m.you = [
        L(far(grip, dir, big), far(grip, dir, -big), YOU, 6, null, 3),
        D(ball, WHITE, 8, 4),
        D(grip, YOU, 9, 5),
      ];
      break;
    }
    default:
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <rect width={W} height={H} fill="#000" opacity=".3" />
      {on.addr && phase !== "setup" && (
        <g>
          {skel(YA, "rgba(255,255,255,.8)", 3, [5, 7], 0.75)}
          {m.addr}
        </g>
      )}
      {on.pro && (
        <g>
          {skel(G, PROC, 6, null, 0.85)}
          {m.pro}
        </g>
      )}
      {on.you && (
        <g>
          {skel(Y, WHITE, 4, null, 0.95)}
          {m.you}
        </g>
      )}
    </svg>
  );
}
