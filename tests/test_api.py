"""API tests through FastAPI's test client, on an empty temporary sessions folder (no video, no
pose model: these run in about a second). The end-to-end suite (tests/e2e.py) covers real swings."""

import importlib
import json
import os
import sys
import tempfile

import pytest
from fastapi.testclient import TestClient

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


@pytest.fixture(scope="module")
def client():
    tmp = tempfile.mkdtemp()
    os.environ["SWING_SESSIONS"] = tmp  # read when routes.common is imported
    sys.path.insert(0, ROOT)
    for m in [m for m in sys.modules if m == "server" or m.startswith("routes")]:
        del sys.modules[m]
    server = importlib.import_module("server")
    yield TestClient(server.app)
    del os.environ["SWING_SESSIONS"]


def test_fresh_install_has_no_sessions(client):
    """A new install shows empty history, no latest swing and no range session."""
    r = client.get("/api/overview").json()
    assert r["history"] == [] and r["latest"] is None
    assert len(r["metrics"]) == 15
    assert client.get("/api/history").json() == {"sessions": []}
    assert client.get("/api/range").json() == {"current": None, "finished": False}


def test_api_version_matches_the_app():
    """The server's API_VERSION is the same number the web app expects."""
    src = open(os.path.join(ROOT, "web", "src", "App.jsx")).read()
    from routes.common import API_VERSION

    assert f"const API_VERSION = {API_VERSION};" in src


def test_drill_library_lists_every_family(client):
    """The drill library returns all 7 fault families, each with 4 rungs."""
    fams = client.get("/api/drills").json()["families"]
    assert {f["key"] for f in fams} == {
        "address",
        "arm_hang",
        "backswing_posture",
        "trail_arm",
        "early_extension",
        "head",
        "swing_plane",
    }
    assert all(len(f["rungs"]) == 4 for f in fams)


def test_a_drill_is_marked_seen_once(client):
    """Marking a drill seen twice stores it once and the drill page reports it as seen."""
    did = client.get("/api/drills").json()["families"][0]["rungs"][0]["drills"][0]["id"]
    assert client.get(f"/api/drills/{did}").json()["seen"] is False
    client.post(f"/api/drills/{did}/seen")
    seen = client.post(f"/api/drills/{did}/seen").json()["seen"]
    assert seen.count(did) == 1
    assert client.get(f"/api/drills/{did}").json()["seen"] is True


def test_unknown_drill_is_404(client):
    """A drill id that does not exist gives 404 for both reading and marking seen."""
    assert client.get("/api/drills/not-a-drill").status_code == 404
    assert client.post("/api/drills/not-a-drill/seen").status_code == 404


def test_practice_this_needs_a_swing_first(client):
    """ "Practice this" with no analyzed swing is refused with a clear message."""
    r = client.post("/api/range/practice", json={"family": "head", "bucket": "small"})
    assert r.status_code == 400 and "Analyze a swing first" in r.json()["detail"]


def test_bad_input_is_refused(client):
    """An unknown family, no swings, or a 5000-ball bucket each give 400."""
    assert client.post("/api/range/practice", json={"family": "nope"}).status_code == 400
    assert client.post("/api/range/from-swings", json={"swings": [], "bucket": "medium"}).status_code == 400
    assert (
        client.post(
            "/api/range/from-swings", json={"swings": [{"session": "a", "clip": "b"}], "bucket": 5000}
        ).status_code
        == 400
    )


def test_files_outside_the_sessions_folder_cant_be_read(client):
    """Path tricks like ../ never serve server source files or files outside sessions/."""
    for p in ("/api/sessions/..%2F..%2Fetc/images/passwd", "/api/sessions/x/images/..%2F..%2F..%2Fserver.py"):
        assert client.get(p).status_code == 404, p
    # /media/../server.py normalises to /server.py: the app's index.html answers, never the file
    for p in ("/media/..%2Fserver.py", "/models/..%2Fserver.py", "/server.py", "/routes/common.py"):
        r = client.get(p)
        assert "FastAPI" not in r.text and "import " not in r.text, p


def test_removed_endpoints_are_gone(client):
    """Old endpoints that were taken out return 404."""
    assert client.get("/api/practice").status_code == 404
    assert client.get("/api/checkins/1").status_code == 404


def test_swing_video_and_3d(client):
    """A swing's video is served in parts (phones need that to jump around in it), its 3D by swing, and
    neither can reach a file outside the session."""
    from routes.common import SESSIONS

    d = os.path.join(SESSIONS, "2026-12-22_replay")
    for sub in ("clips", "results"):
        os.makedirs(os.path.join(d, sub))
    with open(os.path.join(d, "clips", "swing.mov"), "wb") as f:
        f.write(b"0123456789")
    metrics = [{"key": k, "value": 0.0} for k in ("hip_bend", "trail_elbow_top", "early_extension")]
    for clip, video in [("swing", "swing.mov"), ("gone", "gone.mov"), ("sneaky", "../../../secret.mov")]:
        with open(os.path.join(d, "results", clip + ".json"), "w") as f:
            json.dump({"clip": video, "score": {"metrics": metrics}}, f)
    with open(os.path.join(d, "results", "swing_3d.json"), "w") as f:
        json.dump({"frames": []}, f)

    base = "/api/sessions/2026-12-22_replay/swings"
    swing = client.get(f"{base}/swing").json()
    assert swing["has_video"] and swing["has_3d"]
    r = client.get(f"{base}/swing/video", headers={"Range": "bytes=2-4"})
    assert (r.status_code, r.content, r.headers["content-type"]) == (206, b"234", "video/mp4")
    assert client.get(f"{base}/swing/3d").json() == {"frames": []}
    for clip in ("gone", "sneaky", "nothing"):
        assert client.get(f"{base}/{clip}/video").status_code == 404
        assert client.get(f"{base}/{clip}/3d").status_code == 404
    assert client.get(f"{base}/gone").json()["has_video"] is False


def test_lines_over_the_video_come_from_the_saved_pose(client):
    """The replay's body lines: the pose file this result came from (not the one of an earlier try), as shares
    of the picture; 404 when there is none."""
    import numpy as np

    from routes.common import SESSIONS

    d = os.path.join(SESSIONS, "2026-12-23_lines", "results")
    os.makedirs(d)
    px = np.full((4, 33, 3), 50.0)
    px[1] = np.nan  # a missed frame is filled in
    for tag, t0 in (("_fast", 900.0), ("_full", 0.0)):
        px[0, 0, 0] = t0
        np.savez(os.path.join(d, f"a_pose_s1{tag}.npz"), px=px, ts=t0 + np.arange(4) * 10, wh=(100, 200))
    r = {
        "events": {"address": 2},
        "event_ms": {"address": 20.0},
        "plane": {"address": {"p0": [10, 20]}, "ball": [50, 100]},
    }
    for clip, doc in (("a", r), ("b", r), ("old", {})):
        with open(os.path.join(d, clip + ".json"), "w") as f:
            json.dump(doc, f)
    base = "/api/sessions/2026-12-23_lines/swings"
    got = client.get(f"{base}/a/lines").json()
    assert got["size"] == [100, 200] and got["ms"] == [0, 10, 20, 30]
    assert len(got["points"]) == 4 and got["points"][1][:4] == [0.25, 0.25, 0.5, 0.25]
    assert got["plane"] == [[0.1, 0.1], [0.5, 0.5]]
    for clip in ("b", "old", "nothing"):
        assert client.get(f"{base}/{clip}/lines").status_code == 404


def test_adding_a_swing_starts_an_analysis_with_no_range_session(client, monkeypatch):
    """Added swings are analyzed on their own, and videos with the same name are both kept."""
    from routes import uploads
    from routes.common import SESSIONS

    ran = []

    class Job:
        code = None

        def __init__(self, cmd, **_):
            ran.append(cmd)

        def poll(self):
            return self.code

    monkeypatch.setattr(uploads.subprocess, "Popen", Job)
    video = lambda n: [("clips", (name, b"v", "video/mp4")) for name in n]
    name = client.post("/api/swings", files=video(["trim.mov", "Trim.MOV"])).json()["name"]
    d = os.path.join(SESSIONS, name)
    assert sorted(os.listdir(os.path.join(d, "clips"))) == ["Trim_2.MOV", "trim.mov"]
    assert len(ran) == 1 and not os.path.exists(os.path.join(d, "range.json"))
    assert client.get("/api/overview").json()["adding"] == [name]
    assert client.get("/api/range").json()["current"] != name
    url = f"/api/sessions/{name}/status"
    assert client.get(url).json()["running"]
    with open(os.path.join(d, "session.json"), "w") as f:
        json.dump({"swings": [{"clip": "trim"}, {"clip": "Trim_2", "error": "no golfer"}]}, f)
    Job.code = 0
    got = client.get(url).json()
    assert got["finished"] and got["skipped"] == 1
    second = client.post("/api/swings", files=video(["a.mov"])).json()["name"]
    assert second != name
    Job.code = 1
    assert client.get(f"/api/sessions/{second}/status").json()["failed"]
    uploads.JOBS.clear()  # the server was restarted during the analysis
    assert "stopped" in client.get(f"/api/sessions/{second}/status").json()["error"]
    assert client.post("/api/swings", files=video("abcd")).status_code == 400
    assert client.get("/api/sessions/nothing-here/status").status_code == 404


def test_real_pro_photos_are_optional(client, tmp_path, monkeypatch):
    """A computer without the pro photos answers 404 (the app then draws the typical pro); with them, only
    photos in that pro's folder are served."""
    from routes import sessions

    assert client.get("/api/pros/99999").status_code == 404
    d = tmp_path / "data" / "pros" / "7"
    d.mkdir(parents=True)
    (d / "pro.json").write_text('{"id": "7", "player": "A Pro"}')
    (d / "top.jpg").write_bytes(b"jpg")
    monkeypatch.setattr(sessions, "ROOT", str(tmp_path))
    assert client.get("/api/pros/7").json()["player"] == "A Pro"
    assert client.get("/api/pros/7/top.jpg").content == b"jpg"
    assert client.get("/api/pros/7/pro.json").status_code == 404


def test_demo_swings_step_aside_for_the_golfers_own(client):
    """A demo swing is shown until the golfer has a swing of their own, then left out of progress."""
    path = os.path.join(os.environ["SWING_SESSIONS"], "history.json")
    row = {"overall": 5, "swings": 1, "phases": {}, "urgency": {}, "median": None}
    demo, own = {**row, "session": "2020-01-02_range", "demo": True}, {**row, "session": "2020-01-01_range"}
    try:
        for rows, shown in (([demo], [demo]), ([own, demo], [own])):
            with open(path, "w") as f:
                json.dump(rows, f)
            names = [h["session"] for h in client.get("/api/overview").json()["history"]]
            assert names == [r["session"] for r in shown]
    finally:
        os.remove(path)
