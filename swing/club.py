"""Swing plane from a down-the-line clip, by finding the club shaft in a few frames.

No tracking and no extra model: the pose already gives the hands, and the shaft is the straight thin
line running out of them. For each frame we try every angle (and a small sideways offset, since the
wrists sit just off the grip) and keep the ray that looks most like a thin line (one shade all along,
different from both sides alike, in any colour channel) AND whose pixels moved: the camera is still,
so comparing with a median background of the swing rules out the horizon, trees, legs and mat
lines. A few seconds per swing.

1. Address: the shaft runs from the hands down to the ball. That line is the swing plane, and where
   it reaches toe level is the ball.
2. Hands "at hip height" going back and coming down (the hands 30% of the way up from address to the
   top). There the classic check is where the butt of the club points: on plane, at the ball.
3. club_plane_back / club_plane_down = the angle (degrees) between the shaft and the line from the
   hands to the ball. + = steeper (the butt points inside the ball, toward the feet), - = flatter
   (it points out past the ball). Coming down, + is the steep / over-the-top move, - is a club stuck
   under the plane. The 7 frames around each checkpoint must mostly sit on one smooth trend.

Left-handers: angles are measured mirrored, so the signs mean the same for everyone.
Needs only the shaft's direction near the hands, so a clubhead that leaves the frame is fine.
"""

from collections.abc import Sequence

import cv2
import numpy as np

RISE = 0.3  # "hands at hip height" = this far up from address height to top height
SPAN = 3  # frames each side of a checkpoint that count
MAX_OFF = 45  # degrees: a reading further off plane than this is something else (a leg, the head)
REACH = 1.6  # torso lengths searched out from the hands (a driver reaches ~1.8)
GAP = 0.2  # torso lengths the hands move between the two pictures compared for motion
CHAIN = 6  # frames each side looked at, so the shaft can be followed in and out of clutter
TURN = (
    0.4  # score lost per degree the shaft turns between frames (it moves smoothly; a leg doesn't follow it)
)
AGREE = 5  # degrees: how close a frame must sit to the smooth trend through its neighbours
CLASH = 8  # degrees: how far the checkpoint's own frame may sit from the trend
MOVED = 12  # grey levels: a pixel this different from the background moved
# No floor: a real shaft can score below zero on a busy background; frames are checked for agreement instead.
MIN_SCORE = -1e9


def hands_at(px: np.ndarray, i: int) -> np.ndarray:
    """Pixel position of the hands in frame i: the midpoint of the wrists (landmarks 15/16)."""
    return np.nanmean(px[i, [15, 16], :2], axis=0)


def torso_len(px: np.ndarray, i: int) -> float:
    """Shoulder-to-hip distance in pixels in frame i: the unit for every distance in this file."""
    sh = np.nanmean(px[i, [11, 12], :2], axis=0)
    hp = np.nanmean(px[i, [23, 24], :2], axis=0)
    return float(np.linalg.norm(sh - hp))


def checkpoints(px: np.ndarray, ev: dict[str, int], rise: float = RISE) -> tuple[int | None, int | None]:
    """Pose samples for 'hands at hip height' going back and coming down (None if not reached)."""
    from scipy.signal import medfilt

    hy = np.array([hands_at(px, i)[1] for i in range(len(px))])
    ok = ~np.isnan(hy)
    hy = np.interp(np.arange(len(hy)), np.flatnonzero(ok), hy[ok])
    hy = medfilt(hy, 5)  # one bad pose frame can't trip it
    a, t_a, top, imp = ev["address"], ev["takeaway"], ev["top"], ev["impact"]
    y = hy[a] - rise * (hy[a] - hy[top])  # image y grows downward, so up is minus
    # the first frame where the hands cross y and stay past it for 3 frames (not a one-frame blip)
    stays = lambda i, up: all((hy[j] <= y) if up else (hy[j] >= y) for j in range(i, min(i + 3, len(hy))))
    back = next((i for i in range(t_a, top + 1) if stays(i, True)), None)
    down = next((i for i in range(top, imp + 1) if stays(i, False)), None)
    return back, down


def _samp(g, Q):
    """Image values at the (sub-pixel) points Q, by bilinear interpolation."""
    return cv2.remap(
        g,
        Q[:, 0:1].astype(np.float32),
        Q[:, 1:2].astype(np.float32),
        cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REPLICATE,
    )[:, 0]


def best_ray(
    img: np.ndarray,
    change: np.ndarray | None,
    origin: np.ndarray,
    torso: float,
    degs: Sequence[float],
    L: float,
    t0: float = 0.15,
    t1: float = 0.9,
    offs: tuple[float, ...] = (-0.06, -0.03, 0, 0.03, 0.06),
    min_in: float = 0.5,
    top: int = 0,
) -> dict | list[dict] | None:
    """The most shaft-like ray from `origin`: a thin line in `img` (any colour channel) along which
    most pixels also changed (`change`, see _change). degs in image convention (0 = right, 90 = down).
    Returns {deg, u (unit direction), p0 (start), score, L} or None; with top=k, the k best rays at
    least 8 degrees apart (best first)."""
    chans = [cv2.GaussianBlur(c, (3, 3), 0) for c in cv2.split(img)]
    H, W = change.shape
    side = max(2.5, 0.018 * torso)
    t = np.linspace(t0 * L, t1 * L, 48)
    best, cands = None, []
    for deg in degs:
        th = np.radians(deg)
        u = np.array([np.cos(th), np.sin(th)])
        n = np.array([-u[1], u[0]])
        for o in offs:
            P = origin[None] + o * torso * n[None] + t[:, None] * u[None]
            ok = (P[:, 0] > 2) & (P[:, 0] < W - 3) & (P[:, 1] > 2) & (P[:, 1] < H - 3)
            if ok.mean() < min_in:
                continue
            P = P[ok]
            outer = P[len(P) // 3 :]  # the far part: only the club moves fast out there
            if (
                np.mean(_samp(change, outer) > MOVED) < 0.6
            ):  # still or slow things: horizon, trees, legs, arms, torso
                continue
            # A shaft is a thin line: its pixels differ from both sides by the same amount and
            # in the same direction (darker or lighter) all along. Scored per colour channel.
            score = -1e9
            for g in chans:
                c, a, b = _samp(g, P), _samp(g, P + side * n), _samp(g, P - side * n)
                d = c - (a + b) / 2
                resp = np.sign(np.median(d)) * d - 0.5 * np.abs(
                    a - b
                )  # one polarity all along, both sides alike
                score = max(score, float(np.percentile(resp, 35)))  # most of the ray must look like shaft
            cand = {"deg": float(deg), "u": u, "p0": origin + o * torso * n, "score": score, "L": L}
            cands.append(cand)
            if best is None or score > best["score"]:
                best = cand
    if top:
        cands.sort(key=lambda c: -c["score"])
        keep = []
        for c in cands:
            if all(abs((c["deg"] - k["deg"] + 180) % 360 - 180) > 8 for k in keep):
                keep.append(c)
            if len(keep) == top:
                break
        return keep
    return best


def _refine(img, change, r, torso):
    """Second pass on a found ray: half-degree steps within 2 degrees, smaller sideways offsets."""
    degs = np.arange(r["deg"] - 2, r["deg"] + 2.01, 0.5)
    return best_ray(img, change, r["p0"], torso, degs, r["L"], offs=(-0.015, 0, 0.015)) or r


def _change(im, ref):
    """How much each pixel differs from `ref`, biggest colour channel. The camera doesn't move, so
    the horizon, trees and mat lines vanish and the moving club stays (a pink shaft on blue sky
    differs in colour even where the grey levels match)."""
    return np.abs(im - ref).max(axis=2)


def shaft_angle(p0: np.ndarray, u: np.ndarray, ball: np.ndarray, side: int) -> float:
    """Signed angle (deg) between the shaft line and the hands->ball line: + = steeper (the shaft
    line passes inside the ball), - = flatter (outside it). Mirrored for lefties."""
    ax = -np.asarray(u, float)
    b = np.asarray(ball, float) - np.asarray(p0, float)
    b /= np.linalg.norm(b)
    ang = float(np.degrees(np.arctan2(b[0] * ax[1] - b[1] * ax[0], b @ ax)))
    ang = (ang + 90) % 180 - 90  # a line has no direction: fold to -90..90
    return ang * side


def agree(fs: list[dict], at: float, tol: float = AGREE) -> float | None:
    """The shaft turns smoothly, so the readings around a checkpoint should sit on a straight trend
    over time. Fit that trend robustly (best pair of frames, most frames within `tol`), and read it
    at frame `at`. None unless 4+ frames fit (one bad frame - a leg, a shirt edge - can't drag it)."""
    pts = [(f["f"], f["angle"]) for f in fs]
    best = []
    for a in range(len(pts)):
        for b in range(a + 1, len(pts)):
            (x0, y0), (x1, y1) = pts[a], pts[b]
            k = (y1 - y0) / (x1 - x0)
            ins = [(x, y) for x, y in pts if abs(y0 + k * (x - x0) - y) <= tol]
            if len(ins) > len(best):
                best = ins
    if len(best) < 4:
        return None
    x, y = np.array(best, float).T
    k, c = np.polyfit(x, y, 1)
    return round(float(k * at + c), 1)


def contradicted(value: float | None, seen: float | None, limit: float = CLASH) -> bool:
    """True when the club found in the checkpoint's own photo (`seen`, degrees) is far from the trend
    through its neighbours (`value`). One of the two is wrong, so neither is worth coaching."""
    return value is not None and seen is not None and abs(seen - value) > limit


def trusted(values: dict[str, float], plane: dict | None) -> dict[str, float]:
    """`values` without the club planes their own photo contradicts. plane: from overlay()."""
    seen = {f"club_plane_{k}": ((plane or {}).get(k) or {}).get("angle") for k in ("back", "down")}
    return {k: v for k, v in values.items() if not contradicted(v, seen.get(k))}


def _chain(cands):
    """Viterbi over frames: one candidate ray per frame, best total score minus TURN per degree the
    ray turns from one frame to the next."""
    if not cands:
        return []
    acc = [[c[0]["score"] for c in cands[0]]]
    back = [[None] * len(cands[0])]
    for t in range(1, len(cands)):
        row, brow = [], []
        for c in cands[t]:
            opts = [
                acc[-1][k] - TURN * abs((c[0]["deg"] - p[0]["deg"] + 180) % 360 - 180)
                for k, p in enumerate(cands[t - 1])
            ]
            k = int(np.argmax(opts))
            row.append(opts[k] + c[0]["score"])
            brow.append(k)
        acc.append(row)
        back.append(brow)
    k = int(np.argmax(acc[-1]))
    path = []
    for t in range(len(cands) - 1, -1, -1):
        path.append(cands[t][k])
        k = back[t][k]
    return path[::-1]


def _grab(path, wanted):
    """{frame: image} for the wanted frame numbers, decoding straight through: seeking with
    CAP_PROP_POS_FRAMES lands on the wrong frame in some files."""
    wanted = sorted(set(int(f) for f in wanted))
    out = {}
    cap = cv2.VideoCapture(str(path))
    f = 0
    try:
        for w in wanted:
            while f < w and cap.grab():
                f += 1
            if f != w:
                break
            ok, im = cap.read()
            f += 1
            if ok:
                out[w] = im.astype(np.float32)
    finally:
        cap.release()
    return out


def measure(
    path: str, px: np.ndarray, idx: np.ndarray, ev: dict[str, int], lefty: bool
) -> tuple[dict[str, float], dict]:
    """({club_plane_back, club_plane_down} in degrees, details). px/idx/ev from pipeline (px not
    mirrored). Metrics are left out when the shaft can't be found."""
    side = -1 if lefty else 1
    a = ev["address"]
    torso = torso_len(px, a)
    cps = [(name, pi) for name, pi in zip(("back", "down"), checkpoints(px, ev)) if pi is not None]
    near = {j for _, pi in cps for j in range(max(0, pi - CHAIN), min(len(idx), pi + CHAIN + 1))}

    def gap(j):
        """Frames to look back until the hands moved GAP torso lengths, so the motion picture
        works the same in slow motion and real time."""
        h, t = hands_at(px, j), torso_len(px, j)
        for k in range(1, min(j, 12) + 1):
            if np.linalg.norm(hands_at(px, j - k) - h) >= GAP * t:
                return idx[j] - idx[j - k]
        return idx[j] - idx[max(0, j - 2)]

    gaps = {j: int(gap(j)) for j in near}
    ims = _grab(
        path, [idx[a], idx[ev["top"]], *(idx[j] for j in near), *(max(0, idx[j] - gaps[j]) for j in near)]
    )
    g0, gt = ims.get(int(idx[a])), ims.get(int(idx[ev["top"]]))
    if g0 is None or gt is None:
        return {}, {"why": "can't read the video"}
    degs = [d if side > 0 else 180 - d for d in np.arange(30, 75, 1.0)]  # down toward the ball side
    d0 = _change(g0, gt)  # at the top the club has left its address spot
    ad = best_ray(g0, d0, hands_at(px, a), torso, degs, 1.5 * torso, t0=0.25, t1=1.0)
    if not ad or ad["score"] < MIN_SCORE:
        return {}, {"why": "no shaft at address"}
    ad = _refine(g0, d0, ad, torso)
    toe_y = float(np.nanmean(px[a, [31, 32], 1]))  # the ball sits about level with the toes
    ball = ad["p0"] + ad["u"] * (toe_y - ad["p0"][1]) / ad["u"][1]  # follow the shaft down to toe level
    det = {
        "address": {
            "f": int(idx[a]),
            "p0": ad["p0"].tolist(),
            "u": ad["u"].tolist(),
            "score": round(ad["score"], 1),
        },
        "ball": ball.tolist(),
    }
    out = {}
    degs_all = [
        x for x in np.arange(0, 360, 1.0) if not 60 <= x <= 120
    ]  # never straight down: that's the legs
    # At each checkpoint: up to 5 candidate rays per frame in a window of frames, then the chain
    # that turns smoothly frame to frame (_chain), then a robust trend through the readings (agree).
    for name, pi in cps:
        js, cands = [], []
        for j in range(max(0, pi - CHAIN), min(len(idx), pi + CHAIN + 1)):
            g = ims.get(int(idx[j]))
            h, tj = hands_at(px, j), torso_len(px, j)
            if g is None or np.isnan(h).any() or not tj:
                continue
            prev = ims.get(max(0, int(idx[j]) - gaps[j]))
            if prev is None:
                continue
            ch = _change(g, prev)  # what moved since a moment ago
            arms = [
                np.degrees(np.arctan2(*(px[j, e, :2] - px[j, w, :2])[::-1])) % 360
                for w, e in ((15, 13), (16, 14))
                if not np.isnan(px[j, [w, e], 0]).any()
            ]
            degs = [
                x for x in degs_all if all(abs((x - d + 180) % 360 - 180) > 15 for d in arms)
            ]  # not up a forearm
            cs = best_ray(g, ch, h, tj, degs, REACH * tj, top=5)
            head = px[j, 0, :2]

            def clear(c, head=head, tj=tj):  # bind this frame's values
                """False if the ray passes through the head (it moves too, so it can look like the shaft)."""
                if np.isnan(head).any():
                    return True
                t = np.clip((head - c["p0"]) @ c["u"], 0, c["L"])
                return np.linalg.norm(c["p0"] + t * c["u"] - head) > 0.25 * tj

            cs = [
                c for c in (cs or []) if abs(shaft_angle(c["p0"], c["u"], ball, side)) <= MAX_OFF and clear(c)
            ]  # nobody swings 45+ degrees off plane
            if cs:
                js.append(j)
                cands.append([(c, g, ch, tj) for c in cs])
        path = _chain(cands)
        frames = []
        for j, (c, g, ch, tj) in zip(js, path):
            if abs(j - pi) > SPAN:
                continue
            r = _refine(g, ch, c, tj)
            frames.append(
                {
                    "f": int(idx[j]),
                    "p0": r["p0"].tolist(),
                    "u": r["u"].tolist(),
                    "score": round(r["score"], 1),
                    "angle": round(shaft_angle(r["p0"], r["u"], ball, side), 1),
                }
            )
        det[name] = {"f": int(idx[pi]), "frames": frames}
        v = agree(frames, int(idx[pi]))
        if v is not None:
            out[f"club_plane_{name}"] = v
    return trusted(out, overlay(det)), det


def overlay(det: dict) -> dict:
    """What the app draws: the address shaft (the plane line, in clip pixels), the ball, and the
    shaft at each checkpoint frame (the reading nearest the checkpoint)."""
    out = {}
    if "address" in det:
        out["address"] = {k: det["address"][k] for k in ("f", "p0", "u")}
        out["ball"] = [round(v, 1) for v in det["ball"]]
    for k in ("back", "down"):
        fr = [f for f in det.get(k, {}).get("frames", []) if "u" in f]
        if fr:
            c = min(fr, key=lambda f: abs(f["f"] - det[k]["f"]))
            out[k] = {
                "f": c["f"],
                "p0": [round(v, 1) for v in c["p0"]],
                "u": [round(v, 4) for v in c["u"]],
                "angle": c["angle"],
            }
    if "why" in det:
        out["why"] = det["why"]
    return out
