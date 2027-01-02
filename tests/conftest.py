"""Shared test data: the one real swing in the repo (numbers only, no pictures), and a video drawn from it."""

import os

import cv2
import numpy as np
import pytest

ROOT = os.path.join(os.path.dirname(__file__), "..")
SAVED = os.path.join(ROOT, "sessions", "2026-11-03_test", "results", "IMG_1384_pose_s1.npz")
SIZE = 640  # height of the drawn video, in pixels
BONES = [(11, 12), (11, 23), (12, 24), (23, 24), (23, 25), (25, 27), (24, 26), (26, 28), (27, 31), (28, 32)]


@pytest.fixture(scope="session")
def saved_swing():
    """The pose numbers of a real swing: px (frames x 33 x 3), idx, ts (ms), wh, fps."""
    return dict(np.load(SAVED))


@pytest.fixture(scope="session")
def drawn_swing(tmp_path_factory, saved_swing):
    """A video of a stick golfer making that swing. Returns {path, px, idx, ts, wh, fps, ball, tilt}.

    The club is drawn so the right answer is known: at setup it points at the ball, and after that its
    grip end points `tilt` degrees to the steep side of the ball in every frame.
    """
    from swing.data import fill_nans
    from swing.phases import detect_phases

    k = SIZE / saved_swing["wh"][1]
    W = int(saved_swing["wh"][0] * k) // 2 * 2
    px = fill_nans(saved_swing["px"]) * k
    ev = detect_phases(px, impact_offset=0)
    hands = px[:, [15, 16], :2].mean(axis=1)
    toes = px[ev["address"], [31, 32], 1].mean()
    drop = toes - hands[ev["address"], 1]
    ball = np.array([hands[ev["address"], 0] + drop / np.tan(np.radians(50)), toes])
    tilt = 8.0
    length = 1.9 * np.linalg.norm(px[0, 11, :2] - px[0, 23, :2])
    path = tmp_path_factory.mktemp("video") / "drawn.mp4"
    out = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), 60, (W, SIZE))
    turn = np.radians(tilt)
    rot = np.array([[np.cos(turn), -np.sin(turn)], [np.sin(turn), np.cos(turn)]])
    for f in range(len(px)):
        im = np.full((SIZE, W, 3), (150, 170, 150), np.uint8)
        for a, b in BONES:
            cv2.line(im, *(tuple(int(v) for v in px[f, j, :2]) for j in (a, b)), (90, 60, 40), 7)
        to_ball = (ball - hands[f]) / np.linalg.norm(ball - hands[f])
        u = to_ball if f < ev["takeaway"] else rot @ -to_ball
        end = hands[f] + u * (np.linalg.norm(ball - hands[f]) if f < ev["takeaway"] else length)
        cv2.line(
            im, tuple(int(v) for v in hands[f]), tuple(int(v) for v in end), (20, 20, 20), 3, cv2.LINE_AA
        )
        out.write(im)
    out.release()
    return {
        "path": str(path),
        "px": px,
        "idx": np.arange(len(px)),
        "ts": np.arange(len(px)) * 1000 / 60,
        "wh": (W, SIZE),
        "fps": 60.0,
        "ball": ball,
        "tilt": tilt,
        "events": ev,
    }
