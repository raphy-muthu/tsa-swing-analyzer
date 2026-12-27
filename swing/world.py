"""3D body for the Analysis tab's 3D view: MediaPipe *world* landmarks (metres, hip-centred) for one swing.

No GPU and no hand work, so it runs on every analyzed swing. One camera can't see depth well, so this
is a stick figure for showing a fault, not a measurement: scores still come from the 2D metrics.

Output (read by web/src/rig.js prep()):
  {joints: 33, fps, events: {address, top, impact, finish}, frames: [[x,y,z]*33 flattened] ...}
Every swing is put in one frame: right-handed (lefties mirrored), toe line along the target line,
mid-hip at address at x = z = 0. MediaPipe axes are kept (y down) because prep() flips them.
"""

import cv2
import numpy as np
from scipy.signal import savgol_filter

from . import club3d
from .data import SWAP


def world_pose(path: str, model: str, f0: int, f1: int, stride: int = 1) -> tuple[np.ndarray, np.ndarray]:
    """World landmarks for video frames f0..f1 (every `stride`-th). Returns (n x 33 x 3, frame numbers).
    Only for swings with no 3D from the main pass (old caches) and for the pro reference: it runs the
    pose model again."""
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions
    from mediapipe.tasks.python.vision import PoseLandmarker, PoseLandmarkerOptions, RunningMode

    opts = PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model)), running_mode=RunningMode.VIDEO, num_poses=1
    )
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 60.0
    f0 = max(0, int(f0))
    cap.set(cv2.CAP_PROP_POS_FRAMES, f0)
    out, frames = [], []
    with PoseLandmarker.create_from_options(opts) as lm:
        i = f0
        while i <= f1:
            ok, bgr = cap.read()
            if not ok:
                break
            if (i - f0) % stride == 0:
                res = lm.detect_for_video(
                    mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)),
                    int(round(i * 1000 / fps)),
                )
                out.append(
                    [[l.x, l.y, l.z] for l in res.pose_world_landmarks[0]]
                    if res.pose_world_landmarks
                    else np.full((33, 3), np.nan)
                )
                frames.append(i)
            i += 1
    cap.release()
    return np.array(out, float), np.array(frames)


def clean(a: np.ndarray, fps: float) -> np.ndarray:
    """Fill missed frames, then smooth: world depth jitters frame to frame and impact blur makes wrists jump."""
    a = a.copy()
    t = np.arange(len(a))
    for j in range(33):
        for k in range(3):
            v = a[:, j, k]
            bad = np.isnan(v)
            if bad.all():
                v[:] = 0
            elif bad.any():
                v[bad] = np.interp(t[bad], t[~bad], v[~bad])
    win = max(7, int(fps / 12) | 1)  # ~80 ms: keeps the downswing, removes the jitter
    if len(a) > win:
        a = savgol_filter(a, win, 3, axis=0)
    return a


def canonical(a: np.ndarray, lefty: bool, addr: int) -> np.ndarray:
    """Right-handed, toe line along the target line (+z in MediaPipe axes), mid-hip at address at the origin."""
    a = a.copy()
    if lefty:
        a[..., 0] *= -1
        for i, j in SWAP:
            a[:, [i, j]] = a[:, [j, i]]
    # MediaPipe's axes follow the camera, so a phone tilted down tips the golfer forward. Level the swing on
    # the feet instead: at address heels and toes are on the ground, so (trail -> lead foot) and (heel -> toe)
    # are both flat. Averaged over a few frames because world depth is noisy.
    w = a[max(0, addr - 4) : addr + 5]
    feet = lambda i, j: (w[:, i] + w[:, j]) / 2
    t = (feet(27, 31) - feet(28, 32)).mean(axis=0)  # trail foot -> lead foot: the target line
    f = ((w[:, 31] - w[:, 29]) + (w[:, 32] - w[:, 30])).mean(axis=0)  # heel -> toe: toward the ball
    down = np.cross(t, f)  # MediaPipe y is down; t x f points down
    down /= np.linalg.norm(down)
    if down[1] < 0:
        down = -down
    z = t - (t @ down) * down
    z /= np.linalg.norm(z)
    R = np.stack([np.cross(down, z), down, z])  # rows: new x (toward ball), y (down), z (target)
    a = a @ R.T
    hip = (a[addr, 23] + a[addr, 24]) / 2
    a[..., 0] -= hip[0]
    a[..., 2] -= hip[2]
    return a


def finish_index(pxm: np.ndarray, ev: dict[str, int], fps_eff: float) -> int:
    """Engine events stop at impact. Finish = hands at their highest within 1.5 s after impact
    (image y is down, so the smallest y)."""
    i0 = ev["impact"]
    i1 = min(len(pxm) - 1, i0 + int(1.5 * fps_eff))
    if i1 <= i0 + 2:
        return i1
    hy = pxm[i0 : i1 + 1, [15, 16], 1].mean(axis=1)
    return i0 + int(np.nanargmin(hy))


def export(path: str, r: dict, pxm: np.ndarray, model: str) -> dict | None:
    """r = analyze_clip() result. pxm = its (filled, right-handed) pixel pose. -> swing3d doc or None.
    Uses the 3D that analyze_clip's pose pass already found (r["_body"]), so it takes no extra time."""
    ev, ef, stride = r["events"], r["event_frames"], r["stride"]
    fps_eff = r["fps"] / stride
    fin = finish_index(pxm, ev, fps_eff)
    f_fin = ef["impact"] + (fin - ev["impact"]) * stride
    pad = int(0.25 * fps_eff) * stride  # a little stillness before address
    f0 = max(0, ef["address"] - pad)
    if r.get("_body") is not None:
        frames = np.asarray(r["_idx"])
        inside = (frames >= f0) & (frames <= f_fin)
        a, frames = r["_body"][inside], frames[inside]
    else:
        a, frames = world_pose(path, model, f0, f_fin, stride)
    if len(a) < 10 or np.isnan(a[:, 0, 0]).mean() > 0.3:
        return None
    at = lambda f: int(np.argmin(np.abs(frames - f)))
    events = {
        "address": at(ef["address"]),
        "top": at(ef["top"]),
        "impact": at(ef["impact"]),
        "finish": len(a) - 1,
    }
    a = canonical(clean(a, fps_eff), r["lefty"], events["address"])
    where = {k: events[k] for k in club3d.PARTS}
    try:
        stick = club3d.for_golfer(path, r, pxm, a, frames, where)
    except Exception as ex:  # the club is extra: never lose the 3D body over it
        print(f"  club in 3D skipped: {ex!r}")
        stick = {}
    return {
        "id": r["clip_base"],
        "player": "You",
        "fps": round(fps_eff, 3),
        "source": "mediapipe-world",
        "joints": 33,
        "events": {**events, "real_fps": round(fps_eff, 3)},
        "frames": np.round(a, 4).reshape(len(a), -1).tolist(),
        **stick,
    }
