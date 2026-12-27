"""The club in 3D, for the Analysis tab's 3D view. For showing, never for scoring.

The body tracker doesn't know about the club, and one camera can't see depth. But a club has a fixed
length and turns in one direction going back and the other coming down, so two numbers describe it:

- turn: how far round it has swung, in degrees. 0 = pointing down at the ball, 90 = level with the ground
  pointing away from the target, 180 = straight up, 270 = level pointing at the target. Going back it
  grows; coming down it shrinks, through 0 at impact to about -300 at the finish.
- slope: how steep its plane looks from behind, in degrees (0 = level, 90 = upright).

data/pro_club.json holds both for the typical pro, measured from 193 tour swings
(tools/reference/build_pro_club.py). For a golfer we start from the pro's club at the same point of the hands'
path, and correct it wherever the shaft can be seen in the golfer's own video.
"""

import json
import os

import cv2
import numpy as np

from . import club

ROOT = os.path.join(os.path.dirname(__file__), "..", "data")
PARTS = ("address", "top", "impact", "finish")
DEGS = np.arange(0, 360, 2.0)  # directions tried, image convention (0 = right, 90 = down)
REACH = np.linspace(0.18, 2.1, 97)  # points along each ray, in torso lengths from the hands
MOVED = 12  # grey levels
WORK = 130  # pixels per torso length the frames are shrunk to
CLEAR = 2.0  # a ray scoring this or more is a shaft we can see
HEAD_UP = 0.03  # metres: the middle of a clubhead resting on the ground
NEAR = 30  # degrees: how far your shaft may be from where the pro's would be


def rays(
    img: np.ndarray,
    background: np.ndarray,
    hands: np.ndarray,
    torso: float,
    arms: list[float],
    head: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    """How much a shaft shows in each direction from the hands: (score, visible length in torsos), one per
    DEGS. A shaft is a thin line, one shade all along, on pixels that differ from the still background.
    arms: directions of the forearms; head: pixel position. Both are thin or moving too, so they lose points."""
    offsets = np.array([-0.06, -0.03, 0, 0.03, 0.06]) * torso
    th = np.radians(DEGS)
    u = np.stack([np.cos(th), np.sin(th)], 1)[:, None, None]
    n = np.stack([-np.sin(th), np.cos(th)], 1)[:, None, None]
    at = hands + offsets[None, :, None, None] * n + (REACH * torso)[None, None, :, None] * u
    side = max(2.5, 0.018 * torso) * n
    moved, soft = np.abs(img - background).max(2), cv2.GaussianBlur(img, (3, 3), 0)

    def look(a, pts, outside):
        q = pts.reshape(len(DEGS), -1, 2).astype(np.float32)
        out = cv2.remap(
            a, q[..., 0], q[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=outside
        )
        return out.reshape(pts.shape[:3] + out.shape[2:])

    mid, a, b = (look(soft, p, (0, 0, 0)) for p in (at, at + side, at - side))
    change = look(moved, at, -999)
    line = None
    for sign in (1, -1):  # lighter or darker than both sides, all along
        r = np.clip(sign * (mid - (a + b) / 2) - 0.5 * np.abs(a - b), -12, 25).max(3)
        r = np.where(change > MOVED, r, -8)
        r = np.where(change < -100, 0, r)  # outside the picture: no evidence either way
        line = r if line is None else np.where(r.sum(2, keepdims=True) > line.sum(2, keepdims=True), r, line)
    total = np.cumsum(line - 2.5, 2)  # the shaft ends where the evidence stops growing
    end = total.argmax(2)
    score = np.take_along_axis(total, end[..., None], 2)[..., 0] / len(REACH)
    best, every = score.argmax(1), np.arange(len(DEGS))
    score, length = score[every, best], REACH[end[every, best]]
    away = lambda d: np.abs((DEGS - d + 180) % 360 - 180)
    for d in arms:
        score[away(d) < 14] -= 6
    to_head = head - hands
    d = np.degrees(np.arctan2(to_head[1], to_head[0]))
    score[(away(d) < 12) & (length < np.linalg.norm(to_head) / torso + 0.35)] -= 6
    return score, length


def look_for_shaft(
    path: str, px: np.ndarray, frames: np.ndarray, samples: list[int], first_look: dict[str, int]
) -> tuple[np.ndarray, np.ndarray]:
    """rays() for the pose samples `samples` of a clip. frames: clip frame of each pose sample. Samples
    listed in first_look (club still at the ball) are compared with the top of the swing, where it is not."""
    torso = club.torso_len(px, samples[0])
    z = min(1.0, WORK / torso)
    ims = club._grab(path, [frames[s] for s in samples])
    ims = {
        k: cv2.resize(v.astype(np.float32), None, fx=z, fy=z, interpolation=cv2.INTER_AREA)
        for k, v in ims.items()
    }
    still = np.median(np.stack(list(ims.values())), 0).astype(np.float32)
    top = ims.get(int(frames[first_look["top"]]), still)
    out = []
    for s in samples:
        im = ims.get(int(frames[s]))
        if im is None:
            out.append((np.full(len(DEGS), -9.0), np.zeros(len(DEGS))))
            continue
        arms = [np.degrees(np.arctan2(*(px[s, e, :2] - px[s, w, :2])[::-1])) for w, e in ((15, 13), (16, 14))]
        back = top if s <= first_look["until"] else still
        out.append(rays(im, back, club.hands_at(px, s) * z, torso * z, arms, px[s, 0, :2] * z))
    return np.array([o[0] for o in out]), np.array([o[1] for o in out])


def direction(turn: np.ndarray, slope: np.ndarray) -> np.ndarray:
    """(n x 3) unit vectors hands -> clubhead in the 3D body's axes (x to the ball, y down, z to the target)."""
    t, s = np.radians(turn), np.radians(slope)
    return np.stack([np.cos(t) * np.cos(s), np.cos(t) * np.sin(s), -np.sin(t)], -1)


def seen_from_behind(turn: np.ndarray, slope: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(direction in the image in degrees, share of the club's length that shows) from the down-the-line camera."""
    up = np.cos(np.radians(turn)) < 0
    return np.where(up, slope + 180, slope) % 360, np.abs(np.cos(np.radians(turn)))


def hand_progress(body: np.ndarray, events: dict[str, int]) -> np.ndarray:
    """0..3 for every frame: how far the hands are along their path in each part of the swing (address, top,
    impact, finish), whatever the tempo. The same clock as progAt() in web/src/rig.js."""
    h = (body[:, 15] + body[:, 16]) / 2
    pad = np.pad(h, ((2, 2), (0, 0)), mode="edge")
    h = sum(pad[i : i + len(h)] for i in range(5)) / 5
    out = np.zeros(len(body))
    for i in range(3):
        a, b = events[PARTS[i]], events[PARTS[i + 1]]
        if b <= a:
            continue
        go = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(h[a : b + 1], axis=0), axis=1))])
        out[a : b + 1] = i + go / max(go[-1], 1e-9)
    out[events["finish"] :] = 3
    return out


def pro_club() -> dict | None:
    """The typical pro's club (data/pro_club.json): {"progress", "turn", "slope", "length"}, or None."""
    p = os.path.join(ROOT, "pro_club.json")
    return json.load(open(p)) if os.path.exists(p) else None


def as_points(body: np.ndarray, turn: np.ndarray, slope: np.ndarray, length: float) -> list[list[float]]:
    """[[grip xyz, head xyz], ...] in the viewer's axes (y up, z away from the target), as rig.js reads it."""
    grip = (body[:, 19] + body[:, 20]) / 2
    head = grip + length * direction(turn, slope)
    flip = np.array([1, -1, -1])
    return np.round(np.concatenate([grip * flip, head * flip], 1), 4).tolist()


def torso_3d(p: np.ndarray) -> float:
    """Shoulders to hips of one 3D pose."""
    return float(np.linalg.norm((p[11] + p[12]) / 2 - (p[23] + p[24]) / 2))


def club_length(p: np.ndarray, slope: float, expected: float) -> float:
    """Hands to clubhead in metres: long enough for the head to rest on the ground at address (3D pose `p`).
    Kept near the `expected` length, so a bad pose can't make a silly club."""
    ground = float(np.max(p[[29, 30, 31, 32], 1]))
    grip = float(p[[19, 20], 1].mean())
    reach = (ground - HEAD_UP - grip) / np.sin(np.radians(slope))
    return float(np.clip(reach, 0.85 * expected, 1.25 * expected))


def expected(body: np.ndarray, events: dict[str, int]) -> tuple[np.ndarray, np.ndarray, float] | None:
    """Where the typical pro's club would be in this golfer's hands: (turn, slope, length), or None."""
    pro = pro_club()
    if not pro:
        return None
    at = hand_progress(body, events)
    turn = np.interp(at, pro["progress"], pro["turn"])
    slope = np.interp(at, pro["progress"], pro["slope"])
    return turn, slope, pro["length"] * torso_3d(body[events["address"]])


def add_expected(doc: dict) -> dict:
    """Give a saved 3D swing with no club the typical pro's, in its own hands (made before clubs were drawn)."""
    if doc.get("club") or not doc.get("frames"):
        return doc
    body = np.array(doc["frames"], float).reshape(len(doc["frames"]), 33, 3)
    events = {k: doc["events"][k] for k in PARTS}
    got = expected(body, events)
    if got:
        turn, slope, length = got
        a = events["address"]
        doc["club"] = as_points(body, turn, slope, club_length(body[a], slope[a], length))
    return doc


def for_golfer(
    path: str, r: dict, px: np.ndarray, body: np.ndarray, frames: np.ndarray, events: dict[str, int]
) -> dict:
    """The golfer's own club for a 3D doc: {"club": points}, or {}.

    r: analyze_clip()'s result; px: its pixel pose, not mirrored; body, frames, events: the 3D doc's frames
    (right-handed), their clip frame numbers and event indexes."""
    got = expected(body, events)
    if not got:
        return {}
    turn, slope, length = got

    idx = np.asarray(r["_idx"])
    a, b = events["address"], events["finish"]
    looks = np.unique(np.linspace(a, b, min(64, b - a + 1)).round().astype(int))
    samples = [int(np.argmin(np.abs(idx - frames[k]))) for k in looks]
    half = a + (events["top"] - a) // 3
    first = {"top": samples[int(np.argmin(np.abs(looks - events["top"])))]}
    first["until"] = samples[int(np.argmin(np.abs(looks - half)))]
    score, _length = look_for_shaft(path, px, idx, samples, first)
    if r["lefty"]:
        score = score[:, ((180 - DEGS) % 360 / 2).astype(int)]

    # where the shaft shows near the expected direction, take its real direction
    want, share = seen_from_behind(turn[looks], slope[looks])
    ks, off = [], []
    for i, k in enumerate(looks):
        d = (DEGS - want[i] + 180) % 360 - 180
        s = np.where(np.abs(d) <= NEAR, score[i] - 0.03 * np.abs(d), -99)
        j = int(s.argmax())
        if share[i] > 0.4 and score[i][j] >= CLEAR:
            ks.append(int(k))
            off.append(float(d[j]))
    keep = agreeing(ks, off)
    if len(keep) >= 4:
        ks, off = np.array(ks)[keep], np.array(off)[keep]
        fix = np.interp(np.arange(len(body)), ks, off)
        gap = np.abs(np.arange(len(body))[:, None] - ks[None]).min(1)
        fade = np.clip(1 - gap / (0.25 * (b - a)), 0, 1)  # far from any sighting, trust the pro's shape
        win = max(3, (b - a) // 24 | 1)
        fix = np.convolve(np.pad(fix * fade, win // 2, mode="edge"), np.ones(win) / win, "valid")
        slope = slope + fix
    return {"club": as_points(body, turn, slope, club_length(body[a], slope[a], length))}


def agreeing(ks: list[int], off: list[float], tol: float = 10) -> list[int]:
    """Indexes of sightings that fit with at least one neighbour: a leg or a mat line seen once is dropped."""
    n = len(ks)
    near = lambda i, j: 0 <= j < n and abs(off[i] - off[j]) <= tol
    return [i for i in range(n) if near(i, i - 1) or near(i, i + 1)]
