"""Smoothed, size-normalized signals the phase detector works from."""

import numpy as np
from scipy.signal import savgol_filter


def torso_len(px: np.ndarray) -> float:
    """Median shoulder-to-hip distance in pixels over the whole clip (MediaPipe landmarks
    11/12 = shoulders, 23/24 = hips). Every distance is divided by this, so a tall or short
    golfer, near or far from the camera, ends up on the same scale. The median ignores the
    few frames where the pose is wrong."""
    sh = px[:, [11, 12], :2].mean(1)
    hp = px[:, [23, 24], :2].mean(1)
    return float(np.median(np.linalg.norm(sh - hp, axis=1)))


def smooth(x: np.ndarray, win: int = 11, poly: int = 2) -> np.ndarray:
    """Savitzky-Golay: fits a small polynomial to each window of frames. Removes MediaPipe's
    frame-to-frame jitter without flattening real peaks the way a moving average would."""
    win = min(win, len(x) - (1 - len(x) % 2))  # the window must be odd and fit inside the clip
    return savgol_filter(x, win, poly, axis=0) if win > poly + 2 else x


def hand_signals(px: np.ndarray, win: int = 11) -> dict[str, np.ndarray]:
    """Hands = midpoint of both wrists, in torso lengths so every clip is on one scale.
    height: + = above hip level (image y is flipped).  speed: torso lengths per frame."""
    L = torso_len(px)
    hands = smooth(px[:, [15, 16], :2].mean(1), win) / L
    hip_y = np.median(px[:, [23, 24], 1].mean(1)) / L  # one fixed hip level for the whole swing
    height = hip_y - hands[:, 1]
    speed = np.linalg.norm(np.gradient(hands, axis=0), axis=1)  # distance moved per frame, any direction
    return {"height": height, "x": hands[:, 0], "speed": speed}
