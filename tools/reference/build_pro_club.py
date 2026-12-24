"""The typical pro's club in 3D, measured from the GolfDB tour swings (see swing/club3d.py).

One clip rarely shows the shaft in every frame, but 193 do: line every swing up on its eight labelled
positions, look for the shaft in every direction, and add the evidence together. Two of the labels are the moments the
shaft is level with the ground, pointing straight away from the camera or at it, which settles the depth.

Writes data/pro_club.json and puts the club into data/pro_3d.json. The slow part (~7 min) is cached in
data/world/club_votes.npz.

Usage: python -m tools.reference.build_pro_club [folder with clips/ and pose/, default data/]
"""

import json
import os
import sys
from multiprocessing import Pool
from pathlib import Path

import cv2
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.optimize import isotonic_regression

from swing import club3d, data

ROOT = Path(__file__).resolve().parents[2]  # repository root
LABELS = ["address", "toe_up", "mid_backswing", "top", "mid_downswing", "impact", "mid_follow", "finish"]
N = 6  # looks per labelled part
SHOWS = 35  # swings that must show the shaft for a moment to count: fewer, and the odd ones decide
# Read by eye from 24 of the swings (every 8th), where the club points along the camera or behind the head.
# Top: the head sits a median 0.25 torso from the hands, so the club points almost exactly at the target.
# Finish: median head 1.25 right of and 0.7 below the hands.
EYE_TURN = {3.0: 265.0, 7.0: -321.0}
EYE_SLOPE = {7.0: 29.0}


def votes(cid):
    """One swing's evidence at every look: (scores, visible lengths, labelled frames), right-handed."""
    cv2.setNumThreads(1)
    d = data.load(cid)
    px = data.unmirrored(cid) if d["lefty"] else d["px"]
    ev = [d["events"][k] for k in LABELS]
    look = np.interp(np.arange(7 * N + 1) / N, range(8), ev).round().astype(int).clip(0, len(px) - 1)
    first = {"top": look[3 * N], "until": look[N // 2]}
    score, length = club3d.look_for_shaft(
        os.path.join(data.ROOT, "clips", f"{cid}.mp4"), px, np.arange(len(px)), look, first
    )
    if d["lefty"]:
        r = ((180 - club3d.DEGS) % 360 / 2).astype(int)
        score, length = score[:, r], length[:, r]
    return score.astype(np.float32), length.astype(np.float32), ev


def pooled(score, length):
    """Per look: the direction most swings agree on, the length that shows there, and how many show it."""
    e = np.clip(score, 0, 6).mean(0)
    out = []
    for i in range(e.shape[0]):
        k = int(e[i].argmax())
        near = [(k + j) % len(club3d.DEGS) for j in (-3, -2, -1, 0, 1, 2, 3)]
        w = e[i][near]
        deg = club3d.DEGS[k] + 2 * float((w * np.arange(-3, 4)).sum() / w.sum())
        shown = score[:, i][:, near] > club3d.CLEAR
        ln = length[:, i][:, near][shown]
        out.append((deg % 360, float(np.percentile(ln, 80)) if len(ln) else 0.0, int(shown.any(1).sum())))
    return np.array(out)


def turn_and_slope(p):
    """Turn and slope at every look, from the pooled directions and visible lengths."""
    w = np.arange(len(p)) / N
    deg, shows, n = p.T
    full = float(np.max(shows[[0, 1, 2, 5 * N]]))  # at the ball the whole club shows
    share = np.clip(shows / full, 0, 1)
    up = (deg > 180) & (deg < 300)

    def highest(lo, hi):  # when the club points straight up: it shows longest
        k = [i for i in range(len(w)) if lo < w[i] < hi and up[i] and n[i] >= SHOWS]
        return w[max(k, key=lambda i: share[i])]

    back, down, through = highest(1, 3), highest(3, 4.9), highest(6, 7)
    turns = {0.0: 0.0, 1.0: 90.0, back: 180.0, down: 180.0, 5.0: 0.0, 6.0: -90.0, through: -180.0, **EYE_TURN}
    fixed = set(turns)
    slopes = dict(EYE_SLOPE)
    for i in range(len(w)):
        if n[i] < SHOWS or share[i] < 0.3:
            continue
        slopes[w[i]] = deg[i] - (180 if up[i] else 0)
        if w[i] in fixed:
            continue
        x = float(np.degrees(np.arccos(share[i])))
        if w[i] < 1:
            ok, t = not up[i], x
        elif w[i] < back:
            ok, t = up[i], 180 - x
        elif w[i] < down:
            ok, t = up[i], 180 + x
        elif w[i] < 5:
            ok, t = True, 180 - x if up[i] else x
        elif w[i] < 6:
            ok, t = not up[i], -x
        elif w[i] < through:
            ok, t = up[i], x - 180
        else:
            ok, t = True, -180 - x if up[i] else x - 360
        if ok:
            turns[w[i]] = t
    # it only turns one way going back and one way coming down: even out looks that say otherwise
    keep = np.array(sorted(turns))
    t = np.array([turns[k] for k in keep])
    weight = np.array([1e6 if k in fixed else 1.0 for k in keep])
    top = int(t.argmax())
    t[: top + 1] = isotonic_regression(t[: top + 1], weights=weight[: top + 1]).x
    t[top:] = isotonic_regression(t[top:], weights=weight[top:], increasing=False).x
    ks = sorted(slopes)
    fine = np.linspace(0, 7, 7 * 30 + 1)
    turn = PchipInterpolator(keep, t)(fine)
    slope = np.interp(fine, ks, [slopes[k] for k in ks])
    slope = np.convolve(np.pad(slope, 7, mode="edge"), np.ones(15) / 15, "valid")
    return fine, turn, slope, full, dict(zip(keep, t))


def main(src):
    cache = Path(src) / "world" / "club_votes.npz"
    data.ROOT = src
    if cache.exists():
        z = np.load(cache)
        score, length, ev = z["score"], z["length"], z["ev"]
    else:
        with Pool(max(1, (os.cpu_count() or 2) - 2)) as pool:
            got = pool.map(votes, data.all_ids(), chunksize=4)
        score, length, ev = (np.array(v) for v in zip(*got))
        np.savez(cache, score=score, length=length, ev=ev)
    w, turn, slope, full, knots = turn_and_slope(pooled(score, length))
    for k, v in sorted(knots.items()):
        print(f"  {k:4.2f} turn {v:6.0f}")

    # labelled clock -> the 3D swing's frames -> the hands' path
    clock = np.median([np.interp(e, [e[0], e[3], e[5], e[7]], [0, 1, 2, 3]) for e in ev], 0)
    path = ROOT / "data" / "pro_3d.json"
    doc = json.loads(path.read_text())
    body = np.array(doc["frames"], float).reshape(len(doc["frames"]), 33, 3)
    s = np.arange(len(body)) / 60  # style.SEG frames per part
    at = np.interp(s, clock, range(8))
    turn, slope = np.interp(at, w, turn), np.interp(at, w, slope)
    progress = club3d.hand_progress(body, doc["events"])
    pro = {
        "note": "Typical pro's club, from GolfDB (tools/reference/build_pro_club.py). See swing/club3d.py.",
        "n": len(score),
        "length": round(full, 3),
        "progress": np.round(progress, 4).tolist(),
        "turn": np.round(turn, 1).tolist(),
        "slope": np.round(slope, 1).tolist(),
    }
    (ROOT / "data" / "pro_club.json").write_text(json.dumps(pro, separators=(",", ":")))
    doc["club"] = club3d.as_points(
        body, turn, slope, club3d.club_length(body[0], slope[0], full * club3d.torso_3d(body[0]))
    )
    path.write_text(json.dumps(doc, separators=(",", ":")))
    print(f"data/pro_club.json: {len(score)} swings, club {full:.2f} torso lengths from the hands")


if __name__ == "__main__":
    main(os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else str(ROOT / "data"))
