"""swing/diagrams.py: the drill drawings in the app are the ones the code draws."""

import os

from swing import diagrams
from tests.conftest import ROOT


def test_the_drawings_in_the_app_are_up_to_date(tmp_path):
    """After a change to a drawing, run `python -m swing.diagrams`; this fails until you do."""
    n = diagrams.build_all(str(tmp_path))
    assert n == len(diagrams.DRILLS) > 20
    shown = os.path.join(ROOT, "web", "public", "diagrams")
    old = [
        f for f in os.listdir(tmp_path) if open(tmp_path / f).read() != open(os.path.join(shown, f)).read()
    ]
    assert old == []


def test_every_drawing_has_its_captions():
    """A drill with a wrong picture also says what is wrong; an unknown drill has no pictures."""
    for drill in diagrams.DRILLS:
        info = diagrams.diagram_info(drill)
        assert info["right_caption"] and bool(info["wrong"]) == bool(info["wrong_caption"])
    assert diagrams.diagram_info("no-such-drill") is None
