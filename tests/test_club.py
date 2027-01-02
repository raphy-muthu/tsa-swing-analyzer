"""swing/club.py: a club reading its own photo contradicts is left out of the scores."""

import numpy as np

from swing import club

PLANE = {"back": {"angle": 3.9}, "down": {"angle": -0.5}}


def test_contradicted_club_readings_are_left_out():
    """The number comes from the frames around the photo; if the photo says otherwise, drop it."""
    values = {"hip_bend": 33.0, "club_plane_back": 3.4, "club_plane_down": -17.8}
    assert club.trusted(values, PLANE) == {"hip_bend": 33.0, "club_plane_back": 3.4}


def test_readings_without_a_photo_are_kept():
    """Older sessions have no club drawing to check against."""
    values = {"club_plane_down": -17.8}
    assert club.trusted(values, None) == values
    assert club.trusted(values, {"why": "no shaft at address"}) == values


def test_the_shaft_is_found_in_a_video(drawn_swing):
    """In a drawn video with a known club, both planes and the ball come out within a few degrees and pixels."""
    v = drawn_swing
    found, details = club.measure(v["path"], v["px"], v["idx"], v["events"], lefty=False)
    assert abs(found["club_plane_back"] - v["tilt"]) < 3, found
    assert abs(found["club_plane_down"] - v["tilt"]) < 3, found
    assert np.linalg.norm(np.array(details["ball"]) - v["ball"]) < 15


def test_no_club_in_the_video_means_no_club_numbers(tmp_path, drawn_swing):
    """An unreadable video gives no club numbers and says why, so the rest of the swing still counts."""
    v = drawn_swing
    found, details = club.measure(str(tmp_path / "gone.mp4"), v["px"], v["idx"], v["events"], lefty=False)
    assert found == {} and details["why"] == "can't read the video"


def test_a_trend_needs_four_frames_that_agree():
    """One bad frame can't drag the reading, and three good ones aren't enough for one."""
    line = [{"f": f, "angle": 2.0 * f} for f in range(5)]
    assert club.agree([*line, {"f": 5, "angle": 40.0}], at=2) == 4.0
    assert club.agree(line[:3], at=1) is None
