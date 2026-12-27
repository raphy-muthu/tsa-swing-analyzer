"""Match a golfer to the tour pros who swing most like them, and re-centre the scoring ranges on those pros.

Why: the tour ranges (data/ranges.json) mix every swing style. A golfer with an upright, short swing gets
judged against flat, long swings too, so part of their "fault" can be style. Here we find the k pros whose
swing *shape* is closest (hand path through the swing + body build, from the 3D pose), then move each
metric's range part of the way toward those pros' median. Posture, hip and head measurements are NOT used
for matching, so the faults those metrics catch can't be matched away.

Depth (along the target line) is the least reliable direction from one camera, so it counts for less.
"""

import json
import os

import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), "..", "data")
SEG = 60  # samples per swing part: address -> top -> impact -> finish = 3*SEG + 1
EV = ["address", "top", "impact", "finish"]
K = 5  # pros in the match: one pro's quirks shouldn't become your faults
PULL = 0.5  # how far the ranges move toward the matched pros (5 pros is a small sample)
DEPTH_W = 0.3
SAMPLES = {
    "halfway back": SEG // 2,
    "top": SEG,
    "halfway down": SEG + SEG // 2,
    "follow-through": 2 * SEG + SEG // 2,
}


def resample(a: np.ndarray, ev: dict[str, int]) -> np.ndarray:
    """frames x 33 x 3 -> (3*SEG+1) x 33 x 3 on one swing clock (address 0, top SEG, impact 2SEG, finish 3SEG)."""
    out = []
    for i in range(3):
        f0, f1 = ev[EV[i]], ev[EV[i + 1]]
        t = np.linspace(f0, f1, SEG + 1)[:-1] if i < 2 else np.linspace(f0, f1, SEG + 1)
        k = np.clip(np.floor(t).astype(int), 0, len(a) - 2)
        u = (t - k)[:, None, None]
        out.append(a[k] * (1 - u) + a[k + 1] * u)
    return np.concatenate(out)


def torso(p: np.ndarray) -> float:
    """Shoulder-mid to hip-mid distance of one 3D pose."""
    return float(np.linalg.norm((p[11] + p[12]) / 2 - (p[23] + p[24]) / 2))


def normalize(a: np.ndarray, ev: dict[str, int]) -> np.ndarray:
    """canonical world pose (swing/world.py) -> resampled, in torso lengths."""
    s = resample(a, ev)
    return s / torso(s[0])


def features(s: np.ndarray) -> np.ndarray:
    """Swing shape from a normalized swing: hands (relative to the hips) at 4 moments + arm and leg length."""
    hand = (s[:, 15] + s[:, 16]) / 2
    f = []
    for i in SAMPLES.values():
        f += [hand[i, 0], hand[i, 1], DEPTH_W * hand[i, 2]]
    p = s[0]
    seg = lambda a, b: np.linalg.norm(p[a] - p[b])
    f.append((seg(11, 13) + seg(13, 15) + seg(12, 14) + seg(14, 16)) / 2)  # arm length
    f.append((seg(23, 25) + seg(25, 27) + seg(24, 26) + seg(26, 28)) / 2)  # leg length
    return np.array(f)


def load_pros() -> dict | None:
    """The pros' swing-shape features (data/pro_styles.json), or None if not built yet."""
    p = os.path.join(ROOT, "pro_styles.json")
    return json.load(open(p)) if os.path.exists(p) else None


def match(doc: dict | None, pros: dict | None = None, k: int = K) -> dict | None:
    """doc: a swing3d doc (swing/world.py).

    Returns {"pros": [{id, player, similarity}], "shift": {metric: delta}}, or None.
    """
    pros = pros or load_pros()
    if not pros or not doc:
        return None
    a = np.array(doc["frames"], float).reshape(len(doc["frames"]), 33, 3)
    f = features(normalize(a, doc["events"]))
    F = np.array([p["features"] for p in pros["pros"]])
    mu, sd = F.mean(axis=0), F.std(axis=0) + 1e-6
    d = np.linalg.norm((F - mu) / sd - (f - mu) / sd, axis=1)
    order, seen = [], set()  # nearest k, one swing per player
    for i in np.argsort(d):
        if pros["pros"][i]["player"] not in seen:
            order.append(i)
            seen.add(pros["pros"][i]["player"])
        if len(order) == k:
            break
    near = [pros["pros"][i] for i in order]
    typical = float(np.median(d))  # how far apart two random-ish swings are
    shift = {}
    for m, p50 in pros["global_p50"].items():
        vals = [p["metrics"][m] for p in near if p["metrics"].get(m) is not None]
        if vals:
            shift[m] = round(PULL * (float(np.median(vals)) - p50), 4)
    return {
        "pros": [
            {
                "id": p["id"],
                "player": p["player"],
                "similarity": round(max(0.0, 1 - float(d[i]) / (2 * typical)), 2),
            }
            for p, i in zip(near, order)
        ],
        "k": k,
        "pull": PULL,
        "n_pros": len(pros["pros"]),
        "shift": shift,
    }


def shifted(ranges: dict[str, dict], m: dict | None) -> dict[str, dict]:
    """Tour ranges re-centred on the matched pros (every percentile moves by the same amount)."""
    if not m or not m.get("shift"):
        return ranges
    out = {}
    for key, r in ranges.items():
        dv = m["shift"].get(key, 0.0)
        out[key] = {**r, **{p: r[p] + dv for p in ("p2_5", "p15", "p50", "p85", "p97_5") if p in r}}
    return out
