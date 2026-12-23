"""swing/content.py: every measurement can be explained on the Analysis tab's Compare view."""

from swing import content
from swing.scoring import METRICS


def test_every_measurement_is_explained():
    """Each has what pros do, why it matters, and a fault name and cost in both directions."""
    for key in METRICS:
        fine = content.coach(key, 0)
        assert fine["pro_line"] and fine["why"], key
        assert fine["short"] is None and fine["cost"] is None, key
        for side in (-1, 1):
            c = content.coach(key, side)
            assert c["short"] and c["cost"], (key, side)


def test_explanations_stay_short():
    """One or two short sentences, readable on a phone between shots."""
    for key, text in content.WHY.items():
        assert len(text) <= 105, (key, len(text))
