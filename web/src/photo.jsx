import { useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { flipped } from "./flip.js";
import { ankles, ballAt, chest, frameBoth, hands, headPt, hip, place, toes } from "./framing.js";
import { showValue } from "./screens/analysis/moments.js";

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

/**
 * The lines over a photo. solo: one golfer only, for Compare: "you" or "real" (s's own photo, src, with
 * your marks or a pro's) or "drawn" (the typical pro, no photo). box: the part to show, [x, y, w, h].
 */
function Lines({ s, pro, phase, metric, size, on, solo, src, box }) {
  const [W, H] = size;
  const at = place(s, pro, phase, size);
  const swapped = solo === "drawn"; // the typical pro takes your place, so every mark is drawn on the pro instead
  const G = at.G,
    Y = swapped ? at.G : at.Y,
    YA = swapped ? at.GA : at.YA;
  const u = H / 900; // stroke unit (frames are about 900 tall)
  const ground = Math.max(Y[31][1], Y[32][1]) + 6 * u;
  const PROC = "#6ee7a8",
    YOU = swapped || solo === "real" ? PROC : "#f5b14a",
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
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < len) return null; // hardly moved: no arrow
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
        grip = swapped ? hands(Y) : P(chk.p0),
        away = Math.hypot(grip[0] - ball[0], grip[1] - ball[1]);
      // dir: hands -> clubhead. The pro's grip end points at the ball.
      const dir = swapped ? [(grip[0] - ball[0]) / away, (grip[1] - ball[1]) / away] : chk.u;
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

  if (solo)
    return (
      <svg viewBox={box.join(" ")} aria-hidden="true">
        {!swapped ? (
          <>
            <image
              href={src}
              width={W}
              height={H}
              transform={s.flipped ? `translate(${W} 0) scale(-1 1)` : undefined}
            />
            <rect width={W} height={H} fill="#000" opacity=".3" />
          </>
        ) : (
          L([box[0], ground], [box[0] + box[2], ground], "rgba(255,255,255,.3)", 4)
        )}
        {m.addr}
        {skel(Y, WHITE, swapped ? 9 : 5, null, swapped ? 0.7 : 0.95)}
        {m.you}
      </svg>
    );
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

/**
 * You next to a pro at the moment `m` is measured: same size and the same marks on both. The pro is a real
 * one who swings like you when this computer has the photos (tools/reference/build_pro_photos.py), else the
 * drawn typical pro. data: a swing with name, images and keypoints. m: the scored measurement.
 */
export function SideBySide({ data, m }) {
  const [typical, setTypical] = useState(PRO);
  const [real, setReal] = useState([]); // the matched pros with photos, closest first
  const [pick, setPick] = useState(null); // a pro's id, "typical", or null = closest
  const ph = phaseFor(data, m.key);
  const src = data.images?.[ph] ? api.image(data.name, data.images[ph]) : null;
  const ids = (data.match?.pros || []).map((p) => p.id).join();
  useEffect(() => {
    let alive = true;
    proPose()
      .then((p) => alive && setTypical(p))
      .catch(() => {});
    Promise.all((ids ? ids.split(",") : []).map((id) => api.proPhotos(id).catch(() => null))).then(
      (ds) => alive && setReal(ds.filter(Boolean)),
    );
    return () => {
      alive = false;
    };
  }, [ids]);

  // only pros who do this one well: a pro can be off in one position too, and that would teach the fault
  const good = real.filter((d) => d.images[ph] && d.metrics[m.key] >= m.p15 && d.metrics[m.key] <= m.p85);
  const chosen = pick === "typical" ? null : good.find((d) => d.id === pick) || good[0] || null;
  const pro = useMemo(
    () => (chosen && !!chosen.lefty !== !!data.lefty ? flipped(chosen) : chosen),
    [chosen, data.lefty],
  );
  const proSrc = pro && api.proPhoto(pro.id, pro.images[ph]);
  const size = useSize(src);
  const proSize = useSize(proSrc);

  const drawable = ok(data.keypoints?.[ph]) && ok(data.keypoints?.setup);
  if (!src || !drawable || size === null)
    return (
      <div className="an-empty" role="status">
        <b>No photo saved for this swing</b>
        <span>New swings you film get a side by side with a pro.</span>
      </div>
    );
  const ready = typical && size;
  const you = ready && place(data, typical, ph, size);
  const them = you && pro && proSize && { ...place(pro, typical, ph, proSize), size: proSize };
  const ball = ready && m.key.startsWith("club") ? ballAt(data, ph, size[1]) : null;
  const waiting = pro && proSize === undefined; // frame once, when both photos are here
  const boxes = you && !waiting ? frameBoth({ ...you, size }, them, ball) : null;
  const box = boxes?.you;
  const name = pro ? pro.player : "Typical pro";
  const word = { setup: "setup", top: "the top", impact: "impact" }[ph] || "hip height";
  const marks = ph === PHASE_OF[m.key] ? m.key : null;
  const lines = { pro: typical, phase: ph, metric: marks };
  return (
    <>
      <div className="an-pair">
        <Panel who={`You at ${word}`} caption="You" value={showValue(m.value, m.unit)} box={box}>
          {box && <Lines {...lines} s={data} src={src} size={size} solo="you" box={box} />}
        </Panel>
        <Panel
          who={`${name} at ${word}`}
          caption={name}
          value={showValue(pro ? pro.metrics[m.key] : m.p50, m.unit)}
          box={box}
        >
          {box && !pro && <Lines {...lines} s={data} size={size} solo="drawn" box={boxes.them} />}
          {box && them && (
            <Lines {...lines} s={pro} src={proSrc} size={proSize} solo="real" box={boxes.them} />
          )}
        </Panel>
      </div>
      {good.length > 0 && (
        <select
          className="an-pick mid"
          aria-label="Compare with"
          value={chosen?.id ?? "typical"}
          onChange={(e) => setPick(e.target.value)}
        >
          {good.map((d) => (
            <option key={d.id} value={d.id}>
              {d.player}
              {d.id === data.match.pros[0].id ? " · swings most like you" : ""}
            </option>
          ))}
          <option value="typical">Typical pro (drawing)</option>
        </select>
      )}
    </>
  );
}

function Panel({ who, caption, value, box, children }) {
  return (
    <figure>
      <div role="img" aria-label={who} style={{ aspectRatio: box ? `${box[2]} / ${box[3]}` : "3 / 5" }}>
        {children}
      </div>
      <figcaption>
        {caption} <b>{value}</b>
      </figcaption>
    </figure>
  );
}

/** The phase a measurement is shown at: its own photo, or the nearest one an older swing has. */
function phaseFor(s, metric) {
  const want = PHASE_OF[metric];
  return s.images?.[want] ? want : FALLBACK[want] || want;
}

/** A photo's [width, height] once loaded; undefined while loading, null if it's gone. */
function useSize(src) {
  const [sized, setSized] = useState(null);
  useEffect(() => {
    if (!src) return;
    let alive = true;
    const img = new Image();
    img.onload = () => alive && setSized({ src, wh: [img.naturalWidth, img.naturalHeight] });
    img.onerror = () => alive && setSized({ src, wh: null });
    img.src = src;
    return () => {
      alive = false;
    };
  }, [src]);
  return sized?.src === src ? sized.wh : undefined;
}
