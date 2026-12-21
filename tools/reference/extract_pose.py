"""
Step 1b: run MediaPipe Pose on every clip, save landmarks in PIXELS.
Also writes a preview image of the impact frame for a few clips so you can eyeball it.

Setup:  download the model once:
  https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task
Usage:  python -m tools.reference.extract_pose data/ pose_landmarker_heavy.task
Output: data/pose/<id>.npz  +  data/previews/<id>_impact.png
"""

import csv
import json
import sys
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python.vision import PoseLandmarker, PoseLandmarkerOptions, RunningMode

N_PREVIEWS = 8
BONES = [
    (11, 12),
    (11, 13),
    (13, 15),
    (12, 14),
    (14, 16),
    (11, 23),
    (12, 24),
    (23, 24),
    (23, 25),
    (25, 27),
    (24, 26),
    (26, 28),
]


def run_clip(clip_path, model_path):
    """MediaPipe pose for every frame of one clip: pixel keypoints, visibility, fps, frame size."""
    opts = PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=model_path), running_mode=RunningMode.VIDEO, num_poses=1
    )
    cap = cv2.VideoCapture(str(clip_path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    W, H = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    px, vis, frames = [], [], []
    with PoseLandmarker.create_from_options(opts) as lm:
        i = 0
        while True:
            ok, bgr = cap.read()
            if not ok:
                break
            frames.append(bgr)
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
            res = lm.detect_for_video(img, int(i * 1000 / fps))  # must strictly increase
            if res.pose_landmarks:
                p = res.pose_landmarks[0]
                # normalized -> pixels, so angles aren't skewed by the crop's aspect ratio
                px.append([[l.x * W, l.y * H, l.z * W] for l in p])
                vis.append([l.visibility for l in p])
            else:
                px.append(np.full((33, 3), np.nan))
                vis.append(np.zeros(33))
            i += 1
    cap.release()
    return np.array(px, float), np.array(vis, float), fps, (W, H), frames


def save_preview(frame, pts, path):
    """Save one frame with the skeleton drawn on it, for checking the pose by eye."""
    img = frame.copy()
    for a, b in BONES:
        if not np.isnan(pts[a, 0]) and not np.isnan(pts[b, 0]):
            cv2.line(
                img, tuple(int(v) for v in pts[a, :2]), tuple(int(v) for v in pts[b, :2]), (0, 255, 0), 2
            )
    cv2.imwrite(str(path), img)


def main(root, model_path):
    """Extract pose for every usable clip in manifest.csv into <root>/pose/<id>.npz (skips done ones)."""
    root = Path(root)
    (root / "pose").mkdir(exist_ok=True)
    (root / "previews").mkdir(exist_ok=True)
    rows = [r for r in csv.DictReader(open(root / "manifest.csv")) if r["status"] == "ok"]
    for k, r in enumerate(rows, 1):
        out = root / "pose" / f"{r['id']}.npz"
        if out.exists():
            continue
        events = json.loads(r["events"])
        px, vis, fps, wh, frames = run_clip(root / "clips" / f"{r['id']}.mp4", model_path)
        np.savez(
            out, px=px, vis=vis, fps=fps, wh=wh, event_names=list(events), event_frames=list(events.values())
        )
        miss = np.isnan(px[:, 0, 0]).mean()
        imp = min(events["impact"], len(frames) - 1)
        if k <= N_PREVIEWS:
            save_preview(frames[imp], px[imp], root / "previews" / f"{r['id']}_impact.png")
        print(
            f"[{k}/{len(rows)}] {r['id']}: {len(px)} frames, {miss:.0%} no-detection, "
            f"impact visibility {np.nanmean(vis[imp]):.2f}"
        )


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
