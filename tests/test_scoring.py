"""Unit tests for swing/scoring.py: the 1-10 urgency scale and how a session score is ranked."""

import pytest

from swing import scoring

# A made-up pro range: middle 70% from 10 to 20 (median 14), outer pros out to 6 and 26.
R = {"p2_5": 6.0, "p15": 10.0, "p50": 14.0, "p85": 20.0, "p97_5": 26.0, "noise": 0.0}


def test_median_scores_1():
    """A value at the tour median scores 1."""
    assert scoring.urgency(14.0, R) == (1.0, 0)


def test_edge_of_pro_band_scores_3():
    """A value at either edge of the pro band (p15 or p85) scores 3."""
    assert scoring.urgency(10.0, R) == (3.0, 0)
    assert scoring.urgency(20.0, R) == (3.0, 0)


def test_each_half_of_the_band_scales_on_its_own():
    # halfway from the median to each edge is 2, even though the two halves differ in width
    """Each side of the median is scaled by its own width."""
    assert scoring.urgency(12.0, R)[0] == pytest.approx(2.0)
    assert scoring.urgency(17.0, R)[0] == pytest.approx(2.0)


def test_outer_pros_score_3_to_6_with_a_side():
    """Between the band edge and p2.5/p97.5 scores 3 to 6, with the direction."""
    assert scoring.urgency(8.0, R) == (pytest.approx(4.5), -1)  # halfway to p2.5, too low
    assert scoring.urgency(26.0, R) == (pytest.approx(6.0), 1)  # at p97.5, too high


def test_beyond_every_pro_tops_out_at_10():
    # 10 = one band width (10) past p97.5
    """Far past every pro, the score stops at 10."""
    assert scoring.urgency(36.0, R) == (pytest.approx(10.0), 1)
    assert scoring.urgency(1000.0, R) == (10.0, 1)


def test_noise_is_subtracted_before_scoring():
    """Measurement noise is taken off before the value is scored."""
    noisy = {**R, "noise": 1.0}
    assert scoring.urgency(21.0, noisy) == (3.0, 1)  # 1 outside, all of it noise


def test_urgency_never_drops_as_you_move_away():
    """Moving further from the median never lowers the score."""
    vals = [scoring.urgency(14 + d, R)[0] for d in range(0, 40)]
    assert vals == sorted(vals)


def test_score_ranks_the_worst_fault_first():
    """The worst fault is fix-first, and its phase takes its score."""
    ranges = scoring.load_ranges()
    m = {k: r["p50"] for k, r in ranges.items() if k in scoring.METRICS}  # every metric at the pro median
    hb = ranges["hip_bend"]
    m["hip_bend"] = hb["p97_5"] + 2 * (hb["p85"] - hb["p15"])  # far too bent over
    s = scoring.score(m, ranges)
    assert s["fix_first"]["key"] == "hip_bend"
    assert s["fix_first"]["urgency"] == 10
    assert s["phases"]["setup"] == 10 and s["overall"] == 10
    assert s["phases"]["top"] == 1 and s["phases"]["impact"] == 1


def test_everything_in_range_means_nothing_to_fix():
    """When every metric is at the median, nothing is flagged to fix."""
    ranges = scoring.load_ranges()
    s = scoring.score({k: r["p50"] for k, r in ranges.items() if k in scoring.METRICS}, ranges)
    assert s["fix_first"] is None and s["ranked"] == [] and s["overall"] == 1


def test_pinned_low_trail_elbow_is_style_not_a_fault():
    """A low trail elbow keeps its honest score but ranks 3 lower, with a style note."""
    ranges = scoring.load_ranges()
    m = {k: r["p50"] for k, r in ranges.items() if k in scoring.METRICS}
    te = ranges["trail_elbow_top"]
    m["trail_elbow_top"] = te["p2_5"] - 0.1 * (te["p85"] - te["p15"])  # just past every pro, low side
    s = scoring.score(m, ranges)
    elbow = next(i for i in s["metrics"] if i["key"] == "trail_elbow_top")
    assert elbow["urgency"] >= 6  # the honest score is still shown
    assert elbow["rank_urgency"] == elbow["urgency"] - 3
    assert elbow["style_note"]


def test_club_metrics_are_optional():
    """Scoring works without the two club-plane metrics."""
    ranges = scoring.load_ranges()
    m = {k: r["p50"] for k, r in ranges.items() if k in scoring.METRICS and k not in scoring.OPTIONAL}
    keys = {i["key"] for i in scoring.score(m, ranges)["metrics"]}
    assert not keys & scoring.OPTIONAL


def test_halves_round_up_like_the_phone():
    """4.5 is a 5 in Python too. Python's round() gives 4, so the phone and the report could disagree."""
    assert [scoring.round_score(u) for u in (2.5, 4.49, 4.5, 10.0)] == [3, 4, 5, 10]
    ranges = scoring.load_ranges()
    values = {k: r["p50"] for k, r in ranges.items()}
    ranges["hip_bend"] = {**R, "p50": 14.0}
    values["hip_bend"] = 18.5  # three quarters of the way from the median to the edge: 1 + 2 * 0.75
    item = next(m for m in scoring.score(values, ranges)["metrics"] if m["key"] == "hip_bend")
    assert (item["urgency_raw"], item["urgency"]) == (2.5, 3)
