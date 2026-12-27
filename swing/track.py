"""The body in every frame of one swing, for the lines and live numbers over the video replay.

Nothing is measured again: analyzing a swing saves the pose of each frame it read
(results/<clip>_pose_s<stride>[_fast].npz), so this works for swings analyzed before the replay had lines.
The points are the ones the scores use, so a live number at impact is the scored one.
"""

import glob
import os

import numpy as np

from .data import fill_nans


def pose_file(results_dir: str, clip: str, r: dict) -> str | None:
    """The saved pose a swing's result came from, or None. A swing that was read twice (first around the
    loudest click, then in full) has two; the right one has the address frame at the address time."""
    a, ms = (r.get("events") or {}).get("address"), (r.get("event_ms") or {}).get("address")
    if a is None or ms is None:
        return None
    for p in sorted(glob.glob(os.path.join(glob.escape(results_dir), glob.escape(clip) + "_pose_s*.npz"))):
        with np.load(p) as z:
            ts = z["ts"]
        if a < len(ts) and abs(ts[a] - ms) < 1:
            return p
    return None


def lines(path: str, r: dict) -> dict | None:
    """{size: [w, h], ms: [...], points: [[x0, y0, x1, y1, ...] per frame], plane: [[x, y], [x, y]] or None}.
    points are the 33 landmarks as a share of the picture, as filmed (left-handers are not mirrored).
    plane: from the hands to the ball along the shaft at address, for swings where the club was seen."""
    with np.load(path) as z:
        px, ts, wh = fill_nans(z["px"])[..., :2], z["ts"], z["wh"].astype(float)
    if np.isnan(px).any():  # a joint that was never found
        return None
    pl = r.get("plane") or {}
    ends = [pl["address"]["p0"], pl["ball"]] if pl.get("address") and pl.get("ball") else None
    return {
        "size": wh.astype(int).tolist(),
        "ms": np.round(ts, 1).tolist(),
        "points": np.round(px / wh, 4).reshape(len(px), -1).tolist(),
        "plane": np.round(np.array(ends) / wh, 4).tolist() if ends else None,
    }
