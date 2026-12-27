"""Unit tests for swing/range.py and the ladder rules in swing/practice.py: how a bucket of balls
becomes a session, how the check swing changes it, and what counts as passing."""

import copy

import pytest

from swing import practice as P
from swing import range as RG


def focus(urgency=6, family="early_extension", metric="early_extension", side=1):
    return {
        "metric": metric,
        "label": "Early extension",
        "urgency": urgency,
        "issue": "hips thrusting toward ball",
        "family": family,
        "side": side,
        "style_note": None,
    }


# ---------------------------------------------------------------- buckets
@pytest.mark.parametrize("bucket,n", [("small", 35), ("medium", 70), ("large", 100), (10, 10), ("200", 200)])
def test_bucket_sizes(bucket, n):
    """Bucket names and ball counts give the right number of balls."""
    assert RG.balls_in(bucket) == n


@pytest.mark.parametrize("bad", [9, 201, "huge"])
def test_bad_buckets_are_refused(bad):
    """Buckets under 10, over 200, or with an unknown name are refused."""
    with pytest.raises(ValueError):
        RG.balls_in(bad)


# ---------------------------------------------------------------- building a session
@pytest.mark.parametrize("bucket", ["small", "medium", "large", 10, 37, 200])
@pytest.mark.parametrize("urgency", [4, 6, 7, 10])
def test_every_ball_is_used_exactly_once(bucket, urgency):
    """The blocks' ball counts add up to the whole bucket."""
    plan = RG.build(focus(urgency), bucket)
    assert sum(b["balls"] for b in plan["blocks"]) == RG.balls_in(bucket)


def test_session_climbs_from_easy_to_realistic():
    """Blocks go warm-up, drill, feel, check, random targets, holes."""
    kinds = [b["kind"] for b in RG.build(focus(5), "medium")["blocks"]]
    assert kinds == ["warmup", "drill", "feel", "check", "random", "game"]


def test_severe_fault_starts_with_a_hold_block_and_no_balls():
    """A fault at 7 or more adds a Hold block that uses no balls."""
    blocks = RG.build(focus(8), "medium")["blocks"]
    assert blocks[1]["kind"] == "hold" and blocks[1]["balls"] == 0


def test_check_swing_is_one_ball():
    """The session has exactly one check swing, and it uses one ball."""
    check = [b for b in RG.build(focus(6), "medium")["blocks"] if b["kind"] == "check"]
    assert len(check) == 1 and check[0]["balls"] == 1


def test_no_focus_gives_a_target_session_without_a_check():
    """With no fault to fix, the plan is a target session with no check swing."""
    plan = RG.build(None, "medium")
    assert plan["focus"] is None
    assert "check" not in [b["kind"] for b in plan["blocks"]]
    assert sum(b["balls"] for b in plan["blocks"]) == 70


def test_block_ids_are_unique():
    """Every block has its own id, so progress saves to the right block."""
    ids = [b["id"] for b in RG.build(focus(8), "large")["blocks"]]
    assert len(ids) == len(set(ids))


def test_a_ladder_worked_on_before_starts_where_it_left_off():
    """A fault practiced before starts at the rung it reached last time."""
    assert RG.build(focus(8), "medium", ladder_rung=3)["start_rung"] == 3


# ---------------------------------------------------------------- the check swing
def test_passing_the_check_keeps_the_plan():
    """A passed check swing leaves the rest of the session unchanged."""
    plan = RG.build(focus(6), "medium")
    before = copy.deepcopy(plan["blocks"])
    assert RG.adapt(plan, 3)["passed"] is True
    assert plan["blocks"] == before


def test_not_yet_turns_the_rest_into_drill_and_feel_work_with_the_same_balls():
    """A failed check turns the remaining balls into more drill and feel work."""
    plan = RG.build(focus(6), "medium")
    res = RG.adapt(plan, 6)
    assert res["passed"] is False
    kinds = [b["kind"] for b in plan["blocks"]]
    assert kinds[kinds.index("check") + 1 :] == ["drill", "feel"]
    assert sum(b["balls"] for b in plan["blocks"]) == 70


@pytest.mark.parametrize(
    "now,start,passed",
    [
        (3, 8, True),  # back in the pro range
        (4, 6, True),  # at the target and better than before
        (4, 4, False),  # at the target but no better: started there
        (5, 8, False),  # better, but not at the target yet
        (2, 2, True),
    ],
)
def test_what_counts_as_passing(now, start, passed):
    """Passing is 3 or lower, or at most 4 and better than the start."""
    assert P.passed(now, start) is passed


def test_next_level_goes_up_one_after_a_pass_and_stops_at_full():
    """A pass moves the ladder up one rung next time, never past Full."""
    plan = RG.build(focus(6), "medium")
    assert RG.next_rung(plan, {"passed": True}) == plan["start_rung"] + 1
    assert RG.next_rung(plan, {"passed": False}) == plan["start_rung"]
    assert RG.next_rung({"start_rung": 4}, {"passed": True}) == 4


# ---------------------------------------------------------------- choosing the focus
def _score(metrics):
    ranked = sorted(
        [m for m in metrics if m["urgency"] > 3], key=lambda m: (-m["rank_urgency"], m["priority"])
    )
    return {"metrics": metrics, "ranked": [m["key"] for m in ranked]}


def _m(key, u, priority=1):
    return {
        "key": key,
        "label": key,
        "urgency": u,
        "rank_urgency": u,
        "priority": priority,
        "issue": "x",
        "value": 100.0,
        "p15": 0.0,
        "p85": 1.0,
    }


def test_focus_is_the_top_ranked_fault():
    """The focus is the highest-ranked fault, with no warning when all swings agree."""
    s = _score([_m("hip_bend", 7), _m("early_extension", 5)])
    f, reason, warning = RG.choose_focus(s, [s, s])
    assert f["metric"] == "hip_bend" and reason == "fault" and warning is None


def test_swings_that_disagree_get_a_warning_not_a_refusal():
    """When swings disagree, the fault is still coached, with a warning."""
    s = _score([_m("hip_bend", 6)])
    other = _score([_m("hip_bend", 2)])
    f, _, warning = RG.choose_focus(s, [s, other])
    assert f["metric"] == "hip_bend" and "1 of your 2" in warning


def test_nothing_above_3_means_no_focus():
    """When every measurement is 3 or lower, there is no focus."""
    s = _score([_m("hip_bend", 3)])
    assert RG.choose_focus(s, [s]) == (None, "in_range", None)


# ---------------------------------------------------------------- drills
def test_drills_only_use_common_range_gear():
    """Every drill uses only club, balls, tees, bag, headcover or phone."""
    allowed = {"club", "ball", "balls", "tee", "bag", "headcover", "phone"}
    for d in P.all_drills().values():
        assert set(d["gear"]) <= allowed, d["id"]


def test_every_family_has_four_rungs_with_drills():
    """Every fault family has rungs 1 to 4, each with at least one drill."""
    for fam, lad in P.LADDERS.items():
        assert sorted(lad) == [1, 2, 3, 4], fam
        assert all(lad[r] for r in lad), fam


def test_check_swing_goal_is_the_real_pass_mark():
    """The goal on screen and the pass rule must agree for every start and check score."""
    for start in range(1, 11):
        for now in range(1, 11):
            assert P.passed(now, start) == (now <= P.pass_target(start)), (start, now)
    for urgency, mark in ((7, 4), (5, 4), (4, 3)):
        f = {"family": "early_extension", "metric": "early_extension", "side": 1, "urgency": urgency}
        plan = RG.build({**f, "label": "Early extension"}, "medium")
        check = next(b for b in plan["blocks"] if b["kind"] == "check")
        assert check["goal"] == f"Early extension: {mark} or lower"
        assert plan["goal"] == f"Early extension to {mark} on the swing check"


def test_club_note_only_when_the_club_changes_setup():
    """The pros all swing a driver, so a setup fault with a shorter club gets a note. Others don't."""
    setup, hands = {"family": "address"}, {"family": "arm_hang"}
    assert "wedge" in RG.club_note(setup, "wedge")
    assert RG.club_note(hands, "iron")
    assert RG.club_note(setup, "driver") is None
    assert RG.club_note(setup, None) is None
    assert RG.club_note({"family": "early_extension"}, "wedge") is None
    assert RG.club_note(None, "wedge") is None
