"""swing/style.py: finding the pros who swing like the golfer, and moving the ranges toward them."""

import numpy as np
import pytest

from swing import style

EVENTS = {"address": 0, "top": 30, "impact": 45, "finish": 60}


def swing(reach=0.6, size=1.0, height=0.5):
    """A 3D swing document: a fixed body whose hands rise to the top and come back down."""
    body = np.zeros((33, 3))
    body[[11, 12], 1], body[[23, 24], 1] = -0.5, 0.0  # shoulders above hips: a torso of 0.5
    body[[13, 14], 1], body[[25, 26], 1], body[[27, 28], 1] = -0.25, 0.4, 0.8
    frames = np.repeat(body[None], 61, axis=0)
    up = np.interp(np.arange(61), [0, 30, 45, 60], [0, height, 0, height])
    frames[:, [15, 16], 0] = reach / 2
    frames[:, [15, 16], 1] = -up[:, None]
    return {"frames": (frames * size).reshape(61, -1).tolist(), "events": EVENTS}


def features(doc):
    """The swing-shape numbers of a swing document."""
    a = np.array(doc["frames"]).reshape(-1, 33, 3)
    return style.features(style.normalize(a, doc["events"]))


@pytest.fixture
def pros():
    """Six swings by five players, from a short to a long reach; hip_bend grows with the reach."""
    reach = [0.2, 0.4, 0.6, 0.62, 0.8, 1.0]
    names = ["A", "B", "C", "C", "D", "E"]
    return {
        "global_p50": {"hip_bend": 30.0, "missing_one": 1.0},
        "pros": [
            {
                "id": i,
                "player": n,
                "features": features(swing(r)).tolist(),
                "metrics": {"hip_bend": 20 + 20 * r, "missing_one": None},
            }
            for i, (r, n) in enumerate(zip(reach, names))
        ],
    }


def test_the_same_swing_is_the_closest_match(pros):
    """A golfer who swings exactly like a pro gets that pro first, with full similarity."""
    m = style.match(swing(0.8), pros, k=3)
    assert m["pros"][0] == {"id": 4, "player": "D", "similarity": 1.0}
    assert m["n_pros"] == 6 and len(m["pros"]) == 3


def test_a_player_counts_once(pros):
    """Two swings by one player fill one place, so one pro's habits don't count double."""
    players = [p["player"] for p in style.match(swing(0.6), pros, k=5)["pros"]]
    assert sorted(players) == ["A", "B", "C", "D", "E"]


def test_body_size_does_not_matter(pros):
    """A golfer twice as big with the same swing gets the same match."""
    assert style.match(swing(0.4, size=2.0), pros) == style.match(swing(0.4), pros)


def test_ranges_move_part_of_the_way(pros):
    """Each range moves half the way to the matched pros, and a number the pros lack doesn't move."""
    m = style.match(swing(1.0), pros, k=1)
    assert m["shift"] == {"hip_bend": pytest.approx(style.PULL * (40 - 30))}
    ranges = {"hip_bend": {"p15": 25.0, "p50": 30.0, "p85": 35.0, "unit": "deg"}, "other": {"p50": 1.0}}
    moved = style.shifted(ranges, m)
    assert moved["hip_bend"] == {"p15": 30.0, "p50": 35.0, "p85": 40.0, "unit": "deg"}
    assert moved["other"] == {"p50": 1.0}
    assert style.shifted(ranges, None) is ranges


def test_no_3d_means_no_match(pros):
    """A swing read without 3D is scored against all the pros."""
    assert style.match(None, pros) is None


def test_the_real_pros_load():
    """data/pro_styles.json has the features this file works out."""
    pros = style.load_pros()
    assert len(pros["pros"]) > 100
    assert all(len(p["features"]) == len(features(swing())) for p in pros["pros"])
