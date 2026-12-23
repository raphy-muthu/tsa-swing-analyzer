"""swing/club.py: a club reading its own photo contradicts is left out of the scores."""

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
