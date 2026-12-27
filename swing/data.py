"""Load GolfDB reference swings as clean, right-handed pose arrays."""

import glob
import os

import numpy as np

EXCLUDE = {
    726,
    825,
    990,
    1381,  # wrists at shoulder height at impact: bad pose or label
    50,
}  # GolfDB crop box cuts off the head
# MediaPipe indices; L/R swap pairs used when mirroring a left-hander
SWAP = [
    (11, 12),
    (13, 14),
    (15, 16),
    (17, 18),
    (19, 20),
    (21, 22),
    (23, 24),
    (25, 26),
    (27, 28),
    (29, 30),
    (31, 32),
    (1, 4),
    (2, 5),
    (3, 6),
    (7, 8),
    (9, 10),
]
ROOT = os.path.join(os.path.dirname(__file__), "..", "data")


def fill_nans(a: np.ndarray) -> np.ndarray:
    """Linearly interpolate frames where MediaPipe found no pose."""
    a = a.copy()
    t = np.arange(len(a))
    for idx in np.ndindex(a.shape[1:]):
        col = a[(slice(None),) + idx]
        ok = ~np.isnan(col)
        if ok.any() and not ok.all():
            col[~ok] = np.interp(t[~ok], t[ok], col[ok])
    return a


def is_left_handed(px: np.ndarray, w: int) -> bool:
    """Down-the-line: a right-hander's hands are to the RIGHT of the hips at address
    (the ball is between golfer and target, to the right in frame)."""
    p = px[: max(5, len(px) // 10)]
    hands_x = np.nanmean(p[:, [15, 16], 0])
    hips_x = np.nanmean(p[:, [23, 24], 0])
    return hands_x < hips_x


def mirror(px: np.ndarray, w: int) -> np.ndarray:
    """A left-hander's keypoints flipped into a right-hander's: x mirrored across the frame width
    w, and every left/right landmark pair swapped (SWAP), so the same metrics apply."""
    out = px.copy()
    out[..., 0] = w - out[..., 0]
    for a, b in SWAP:
        out[:, [a, b]] = out[:, [b, a]]
    return out


def load(cid: int) -> dict:
    """One GolfDB swing from data/pose/<id>.npz (tools/reference/extract_pose.py): keypoints with gaps filled,
    mirrored if left-handed, plus GolfDB's labelled event frames."""
    d = np.load(os.path.join(ROOT, "pose", f"{cid}.npz"))
    px, w = fill_nans(d["px"]), int(d["wh"][0])
    lefty = bool(is_left_handed(px, w))
    if lefty:
        px = mirror(px, w)
    events = dict(zip([str(n) for n in d["event_names"]], [int(f) for f in d["event_frames"]]))
    return {"id": cid, "px": px, "vis": d["vis"], "fps": float(d["fps"]), "events": events, "lefty": lefty}


def unmirrored(cid: int) -> np.ndarray:
    """One GolfDB swing's keypoints as filmed (left-handers not mirrored), with gaps filled."""
    return fill_nans(np.load(os.path.join(ROOT, "pose", f"{cid}.npz"))["px"])


def all_ids() -> list[int]:
    """Every GolfDB swing id with extracted pose, minus the EXCLUDE list."""
    ids = sorted(int(os.path.basename(f)[:-4]) for f in glob.glob(os.path.join(ROOT, "pose", "*.npz")))
    return [i for i in ids if i not in EXCLUDE]
