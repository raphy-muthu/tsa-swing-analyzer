"""Unit tests for swing/refstats.py: the percentile summary every tour range is stored as."""

from swing import refstats, scoring

FIELDS = {"p2_5", "p15", "p50", "p85", "p97_5", "n", "noise"}


def test_summary_has_every_field_scoring_reads():
    """Rebuilding the ranges must write all five percentiles; a missing one crashes every score."""
    s = refstats.summarize(range(1, 101))
    assert set(s) == FIELDS
    assert s["p50"] == 50.5 and s["n"] == 100
    assert scoring.urgency(50.5, s) == (1.0, 0)


def test_summary_keeps_the_measured_noise():
    """Noise is measured separately, so a rebuild carries it over instead of resetting it."""
    assert refstats.summarize([1, 2, 3], old={"noise": 0.153})["noise"] == 0.153
    assert refstats.summarize([1, 2, 3])["noise"] == 0.0


def test_saved_ranges_are_complete():
    """data/ranges.json has every field for every body measurement."""
    ranges = scoring.load_ranges()
    for key in scoring.METRICS:
        assert FIELDS <= set(ranges[key]), key
