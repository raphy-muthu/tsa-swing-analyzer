"""Retests, trends, coach picks and tempo (swing/progress.py, tempo.py), and how the API uses them: swing
checks reach Progress, demo swings stay out of it, the club stays with a swing."""

import importlib
import json
import os
import sys
import threading

import pytest
from fastapi.testclient import TestClient

from swing import practice, progress, scoring, tempo
from swing import range as RG
from swing.filelock import locked

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEY = "early_extension"


def row(session, urgency, check=None, metric=KEY, **more):
    """One practiced session, as routes/common.py range_rows gives it."""
    return {
        "session": session,
        "focus": {
            "metric": metric,
            "label": RG.label(metric),
            "family": practice.FAMILY_OF[metric],
            "urgency": urgency,
        },
        "start_rung": 2,
        "club": "driver",
        "drills": ["Towel drill"],
        "check": check and {"urgency": check, "value": 0.0, "passed": check <= 3},
        "retest": None,
        **more,
    }


@pytest.mark.parametrize(
    ("start", "now", "held"), [(7, 3, True), (7, 5, True), (7, 6, False), (4, 3, True), (4, 4, False)]
)
def test_held_means_in_the_pro_range_or_two_better(start, now, held):
    """Held: at most 3, or at least 2 better than when the work started. Held goes up a level."""
    r = progress.retest([row("2026-12-01_range", start)], now, "2026-12-05_range")
    assert (r["held"], r["streak"], r["rung"], r["days"]) == (held, int(held), 3 if held else 2, 4)


def test_the_start_score_is_from_when_the_fault_became_the_focus():
    """Two sessions on one fault: 8, then 6. A 6 now is 2 better than the 8, so it held."""
    rows = [row("2026-12-01_range", 8), row("2026-12-02_range", 6)]
    assert progress.due(rows)["start"] == 8
    assert progress.retest(rows, 6, "2026-12-03_range")["held"]
    other = [row("2026-12-01_range", 8), row("2026-12-02_range", 5, metric="hip_bend"), rows[1]]
    assert progress.due(other)["start"] == 6


def test_streaks_count_up_and_a_slip_starts_again():
    """Held twice in a row is 2; slipping sets it back to 0."""
    r1 = progress.retest([row("2026-12-01_range", 7)], 3, "2026-12-02_range")
    rows = [row("2026-12-02_range", 7, retest=r1)]
    assert progress.retest(rows, 2, "2026-12-03_range")["streak"] == 2
    assert progress.retest(rows, 8, "2026-12-03_range")["streak"] == 0


def test_setup_faults_are_only_retested_with_the_same_club():
    """Posture changes with the club, so an iron can't show if a driver setup fix held."""
    rows = [row("2026-12-01_range", 7, metric="hip_bend")]
    assert progress.retest(rows, 3, "2026-12-02_range", "iron") is None
    assert progress.retest(rows, 3, "2026-12-02_range", None)["held"]
    assert progress.retest([row("2026-12-01_range", 7)], 3, "2026-12-02_range", "iron")["held"]


def test_the_trend_says_what_happened_and_not_why():
    """Every score since the work started, in order, with the drills done in between."""
    swings = [{"session": f"2026-12-0{d}_range", "urgency": {KEY: u}} for d, u in ((1, 9), (2, 7), (3, 4))]
    t = progress.trends(swings, [row("2026-12-02_range", 7, check=3)])[0]
    assert [p["urgency"] for p in t["points"]] == [7, 3, 4]
    assert t["line"] == "Dropped 7 → 4 while you practiced Towel drill."
    assert progress.trends(swings, []) == []
    swings[2]["urgency"][KEY] = 7
    t = progress.trends(swings, [row("2026-12-02_range", 7, check=3)])[0]
    assert t["line"] == "Got to 3, now back at 7."


def test_tempo_needs_three_times_in_order():
    """Backswing over downswing; None when the times can't be right."""
    assert tempo.ratio({"takeaway": 0, "top": 900, "impact": 1200}) == 3
    assert tempo.ratio({"takeaway": 0, "top": 900, "impact": 900}) is None
    assert tempo.ratio({"top": 900, "impact": 1200}) is None
    with open(os.path.join(ROOT, "data", "tempo.json")) as f:
        t = json.load(f)
    assert 2 < t["p15"] < t["p50"] < t["p85"] < 6 and t["n"] == 193


def test_only_one_writer_at_a_time(tmp_path):
    """Eight writers add to the same file at once; no addition is lost, and the lock is gone after."""
    path = tmp_path / "history.json"
    path.write_text("[]")

    def add(i):
        with locked(str(path)):
            path.write_text(json.dumps(json.loads(path.read_text()) + [i]))

    ts = [threading.Thread(target=add, args=(i,)) for i in range(8)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert sorted(json.loads(path.read_text())) == list(range(8))
    assert os.listdir(tmp_path) == ["history.json"]
    with locked(str(path)), pytest.raises(TimeoutError), locked(str(path), wait_s=0.1):
        pass


# ---- through the API
@pytest.fixture
def api(tmp_path, monkeypatch):
    """The app on its own empty sessions folder, and a function that adds an analyzed session."""
    monkeypatch.setenv("SWING_SESSIONS", str(tmp_path))
    monkeypatch.syspath_prepend(ROOT)
    for m in [m for m in sys.modules if m == "server" or m.startswith("routes")]:
        monkeypatch.delitem(sys.modules, m)
    client = TestClient(importlib.import_module("server").app)
    with open(os.path.join(ROOT, "web", "src", "engine", "__fixtures__", "swing_img1384.json")) as f:
        base = json.load(f)["metrics"]

    def add(name, demo=False, club="driver", **changes):
        med = {**base, **changes}
        d = tmp_path / name
        (d / "results").mkdir(parents=True)
        if demo:
            (d / "demo").touch()
        sc = scoring.score(med)
        swing = {"metrics": med, "score": sc, "club": club, "swing_no": 1}
        (d / "results" / "a.json").write_text(json.dumps(swing))
        doc = {"name": name, "score": sc, "swings": [{"swing_no": 1, "clip": "a"}], "swing_count": 1}
        (d / "session.json").write_text(json.dumps(doc))
        h = tmp_path / "history.json"
        hist = json.loads(h.read_text()) if h.exists() else []
        hist.append({"session": name, "swings": 1, "median": med, **({"demo": True} if demo else {})})
        h.write_text(json.dumps(hist))
        return sc["fix_first"]["key"]

    def range_session(name, **state):
        st = {"bucket": "small", "club": "driver", "plan": None, **state}
        (tmp_path / name / "range.json").write_text(json.dumps(st))
        return client.get(f"/api/range/{name}").json()

    client.add, client.range_session, client.dir = add, range_session, tmp_path
    return client


def check(api, name, key, value, urgency):
    """The result checkin.py writes for a check swing, read once so the plan adapts."""
    (api.dir / name / "check").mkdir()
    result = {"metric": key, "value": value, "urgency": urgency}
    (api.dir / name / "check" / "result.json").write_text(json.dumps(result))
    api.get(f"/api/range/{name}/check")


def test_a_passed_check_reaches_progress_and_the_next_session(api):
    """After a passed check, the app stops asking for that fix; the next session retests it."""
    key = api.add("2026-12-01_range")
    api.range_session("2026-12-01_range")
    api.post("/api/range/2026-12-01_range/progress", json={"block": 1, "done": True})
    with open(os.path.join(ROOT, "data", "ranges.json")) as f:
        good = json.load(f)[key]["p50"]
    check(api, "2026-12-01_range", key, good, 1)
    latest = api.get("/api/overview").json()["latest"]
    assert latest["checked"]["passed"] and latest["checked"]["now"] == 1
    assert (latest["score"]["fix_first"] or {}).get("key") != key
    got = api.get("/api/progress").json()
    assert got["retest"]["metric"] == key and got["faults"][0]["now"] == 1

    api.add("2026-12-03_range", **{key: good})
    r = api.range_session("2026-12-03_range")
    assert r["retest"]["held"] and r["retest"]["days"] == 2 and r["plan"]["reason"] != "retest"


def test_a_slipped_fix_is_the_focus_again(api):
    """The fault came back, so the session works on it again."""
    key = api.add("2026-12-01_range")
    api.range_session("2026-12-01_range")
    api.post("/api/range/2026-12-01_range/progress", json={"block": 1, "done": True})
    api.add("2026-12-02_range")
    r = api.range_session("2026-12-02_range")
    assert not r["retest"]["held"]
    assert (r["plan"]["reason"], r["plan"]["focus"]["metric"]) == ("retest", key)


def test_practice_on_a_demo_swing_stays_out_of_progress(api):
    """No ladder, no trend, and the row goes away with the demo when the golfer adds a swing."""
    api.add("2026-12-01_range", demo=True)
    name = api.post("/api/range/practice", json={"family": "address", "bucket": "small"}).json()["name"]
    api.get(f"/api/range/{name}")
    api.post(f"/api/range/{name}/progress", json={"block": 1, "done": True})
    api.post(f"/api/range/{name}/finish")
    rows = api.get("/api/history").json()["sessions"]
    assert next(r for r in rows if r["session"] == name)["demo"]
    assert api.get("/api/progress").json()["faults"] == []
    state = api.dir / "practice.json"
    assert not state.exists() or not json.loads(state.read_text()).get("range_ladders")
    api.add("2026-12-02_range")
    assert [r["session"] for r in api.get("/api/history").json()["sessions"]] == ["2026-12-02_range"]
    assert [s["demo"] for s in api.get("/api/swings").json()["swings"]] == [False, True]


def test_the_club_stays_with_a_swing(api):
    """An iron swing that is used again still gets the note that the pros hit driver."""
    api.add("2026-12-01_range", club="iron")
    name = api.post("/api/range/practice", json={"family": "address", "bucket": "small"}).json()["name"]
    r = api.get(f"/api/range/{name}").json()
    assert r["club"] == "iron" and "With an iron" in r["plan"]["focus"]["warning"]


def test_files_the_engine_cant_read_are_refused(api):
    """A clear message with no folder name in it, and no session left behind."""
    files = [("clips", ("swing.avi", b"v", "video/avi"))]
    for path in ("/api/swings", "/api/range"):
        r = api.post(path, files=files)
        assert r.status_code == 400 and ".mp4" in r.json()["detail"] and "/" not in r.json()["detail"]
    ok = [("clips", ("swing.mov", b"v", "video/mp4"))]
    assert api.post("/api/swings", files=ok, data={"club": "putter"}).status_code == 400
    assert not [n for n in os.listdir(api.dir) if "_range" in n]


def test_a_coach_assignment_is_checked_saved_and_used_once(api):
    """Only known drills, levels and measurements get in; a session that uses it takes it."""
    item = {"metric": KEY, "drill": "setup-reps", "rung": 2, "note": "Slow!", "date": "2026-12-27"}
    for bad in (
        {"metric": "x"},
        {"drill": ["a"]},
        {"rung": True},
        {"rung": [1]},
        {"note": "x" * 281},
        {"date": "1"},
    ):
        assert api.post("/api/coach", json={**item, **bad}).status_code == 400, bad
    saved = api.post("/api/coach", json={**item, "extra": 1}).json()["coach"]
    assert "extra" not in saved
    api.add("2026-12-01_range")
    swings = [{"session": "2026-12-01_range", "clip": "a"}]
    body = {"swings": swings, "bucket": "small", "coach": True}
    name = api.post("/api/range/from-swings", json=body).json()["name"]
    plan = api.get(f"/api/range/{name}").json()["plan"]
    assert (plan["reason"], plan["focus"]["metric"]) == ("coach", KEY)
    assert next(b for b in plan["blocks"] if b["kind"] == "drill")["steps"][0]["id"] == "setup-reps"
    assert api.get("/api/progress").json()["coach"] is None
    api.post("/api/coach", json=item)
    assert api.post("/api/coach", json={}).json()["coach"] is None


def test_a_new_session_name_never_fills_a_gap(api):
    """Names decide which session is latest, so a deleted one's name must not come back."""
    from routes.common import SESSIONS
    from routes.uploads import new_session_name

    first, second = new_session_name(), new_session_name()
    os.rmdir(os.path.join(SESSIONS, first))
    assert new_session_name() not in (first, second)
