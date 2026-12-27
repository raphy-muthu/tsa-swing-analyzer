"""The in-browser engine reads drills from web/src/engine/practice-data.json, exported from Python."""

import os

from tools.export_practice_data import COPIES, OUT, as_copy, as_text, build_data


def test_practice_data_json_is_up_to_date():
    """The committed JSON matches swing/practice.py, content.py and range.py.

    If this fails, run: python tools/export_practice_data.py
    """
    with open(OUT) as f:
        assert f.read() == as_text(build_data())


def test_pro_data_copies_are_up_to_date():
    """The browser's pro styles and 3D pro match data/."""
    for path, rel in COPIES.items():
        with open(path) as f:
            assert f.read() == as_copy(rel), rel


def test_every_ladder_drill_is_in_the_export():
    """Each drill id a ladder or variant points to has a drill entry, so the JS can't get a missing drill."""
    data = build_data()
    ids = {i for lad in data["ladders"].values() for ds in lad.values() for i in ds}
    ids |= {
        i for by_side in data["variants"].values() for v in by_side.values() for ds in v.values() for i in ds
    }
    assert ids <= set(data["drills"]), ids - set(data["drills"])
    assert os.path.getsize(OUT) < 100_000  # stays small enough to ship to the browser
