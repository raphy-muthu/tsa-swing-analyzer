"""swing/plan.py: the drills in the HTML reports follow the same rules as the app's drills."""

import re

from swing import plan

# Gear no golfer can count on having at the range (requirement R9).
BANNED = re.compile(r"\b(wall|chair|alignment|stick|mirror|rod|cone|strap|band)s?\b", re.IGNORECASE)


def _drills():
    for (key, side), (_why, drills) in plan.DRILLS.items():
        for name, how, _dose in drills:
            yield key, side, name, how


def test_report_drills_only_use_common_gear():
    """No drill in the reports asks for a wall, chair, alignment stick, mirror or other special gear."""
    for key, side, name, how in _drills():
        assert not BANNED.search(name + " " + how), f"{key} {side}: {name}"


def test_every_report_drill_has_a_cue():
    """Every drill has a feel cue, except advice lines such as 'Fix early extension first'."""
    for key, side, name, _how in _drills():
        if name.startswith("Fix "):
            continue
        assert name in plan.CUES, f"{key} {side}: {name} has no cue"


def test_no_cue_is_left_over():
    """Each cue belongs to a drill that still exists, so renamed drills don't leave old cues behind."""
    names = {name for _key, _side, name, _how in _drills()}
    assert set(plan.CUES) <= names, set(plan.CUES) - names
