"""swing/club3d.py: the club in the 3D view."""

import json
import os

import numpy as np

from swing import club3d

ROOT = os.path.join(os.path.dirname(__file__), "..")


def pro():
    return json.load(open(os.path.join(ROOT, "data", "pro_3d.json")))


def test_the_pro_club_points_the_right_way():
    """Viewer axes: x to the ball, y up, z away from the target."""
    doc = pro()
    c = np.array(doc["club"])
    assert len(c) == len(doc["frames"])
    d = c[:, 3:] - c[:, :3]
    length = np.linalg.norm(d, axis=1)
    assert np.ptp(length) < 0.01  # a club doesn't stretch
    d /= length[:, None]
    address, top, impact = (d[doc["events"][k]] for k in ("address", "top", "impact"))
    assert address[0] > 0.5 and address[1] < -0.5  # out and down to the ball
    assert impact[0] > 0.5 and impact[1] < -0.5
    assert top[2] < -0.9  # at the target


def test_the_clubhead_rests_on_the_ground_at_address():
    doc = pro()
    p = np.array(doc["frames"][0]).reshape(33, 3)
    ground = -p[[29, 30, 31, 32], 1].max()
    assert abs(doc["club"][0][4] - ground - club3d.HEAD_UP) < 0.03


def test_an_old_3d_swing_gets_a_club():
    doc = pro()
    before = doc.pop("club")
    frames = doc["frames"]
    got = club3d.add_expected(doc)
    assert got["frames"] == frames
    assert np.allclose(got["club"], before, atol=0.02)
    assert club3d.add_expected({"frames": []}) == {"frames": []}


def test_the_shaft_is_found_in_a_picture():
    """A thin line from the hands is found, with its direction and length."""
    import cv2

    still = np.full((400, 400, 3), 120, np.float32)
    img = still.copy()
    a = np.radians(40)
    end = (int(100 + 180 * np.cos(a)), int(100 + 180 * np.sin(a)))
    cv2.line(img, (100, 100), end, (30, 30, 30), 3)
    score, length = club3d.rays(img, still, np.array([100.0, 100.0]), 100, [], np.array([100.0, 20.0]))
    k = int(score.argmax())
    assert abs(club3d.DEGS[k] - 40) <= 2 and score[k] > club3d.CLEAR
    assert abs(length[k] - 1.8) < 0.15


def test_a_line_seen_once_is_dropped():
    assert club3d.agreeing([0, 1, 2, 3], [2, 3, 25, 4]) == [0, 1]
