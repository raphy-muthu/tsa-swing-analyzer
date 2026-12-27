"""Unit tests for swing/confidence.py: the high / medium / low label on each result."""

import json
import math
import os

import pytest

from swing import confidence as C

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def pro_seen_from(degrees):
    """The median pro's setup, filmed `degrees` off the target line: 33 points as a share of a 1000 px square."""
    with open(os.path.join(ROOT, "data", "pro_3d.json")) as f:
        flat = json.load(f)["frames"][0]
    t = math.radians(degrees)
    return [
        [0.5 + (flat[i] * math.cos(t) + flat[i + 2] * math.sin(t)) / 3, 0.5 + flat[i + 1] / 3]
        for i in range(0, 99, 3)
    ]


def swing(degrees=0, **changes):
    """A well-filmed swing, with any field changed."""
    return {
        "score": {"fix_first": {"key": "early_extension"}},
        "keypoints": {"setup": pro_seen_from(degrees)},
        "crops": {"setup": [0, 0, 1000, 1000]},
        "impact_source": "audio",
        "fps": 120,
        "stride": 1,
        "missing": 0.0,
        **changes,
    }


@pytest.mark.parametrize(
    "degrees, level", [(0, "high"), (15, "high"), (-15, "high"), (25, "medium"), (-25, "medium"), (90, "low")]
)
def test_camera_angle_sets_the_level(degrees, level):
    """A few degrees off the target line is fine, 25 is a caution, and face-on can't be trusted."""
    assert C.of_swing(swing(degrees))["level"] == level


@pytest.mark.parametrize(
    "change, reason",
    [
        ({"impact_source": "pose"}, "sound"),
        ({"fps": 30}, "fps"),
        ({"fps": 240, "stride": 8}, "fps"),
        ({"missing": 0.2}, "missing"),
        ({"crops": {"setup": [0, 0, 200, 200]}}, "size"),
    ],
)
def test_one_problem_is_medium_and_says_which(change, reason):
    """Each video problem lowers the label one step and tells the golfer what it was."""
    assert C.of_swing(swing(**change)) == {"level": "medium", "reasons": [C.REASONS[reason]]}


def test_two_problems_are_low():
    """Problems add up."""
    assert C.of_swing(swing(impact_source="pose", fps=30))["level"] == "low"


def test_old_swings_still_get_a_label():
    """Swings saved before "missing" existed, or with no photo, are judged on what they have."""
    old = swing()
    del old["missing"], old["keypoints"], old["crops"]
    assert C.of_swing(old)["level"] == "high"
    assert C.of_swing({"error": "no golfer"}) is None


def test_swings_that_disagree_lower_the_session():
    """Two swings with different top faults: less certain what to fix."""
    a, b = swing(), swing(score={"fix_first": {"key": "hip_bend"}})
    assert C.of_session(a, [a, a])["level"] == "high"
    assert C.of_session(a, [a, b]) == {"level": "medium", "reasons": [C.REASONS["agree"]]}
