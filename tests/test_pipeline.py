"""The whole analysis on the saved real swing: pose numbers in, phases, measurements and scores out.

The pose model and the sound are replaced, so no video of a person and no model file are needed.
"""

import json
import os
import runpy
import shutil
import sys

import numpy as np
import pytest

import analyze
from swing import data, metrics, pipeline, scoring, video
from tests.conftest import ROOT, SAVED

RATE = 48000


def sound(clicks, seconds=10.0):
    """Quiet noise with a sharp click at each (ms, loudness)."""
    a = np.random.default_rng(1).normal(0, 0.002, int(RATE * seconds)).astype(np.float32)
    for ms, loud in clicks:
        i = int(ms * RATE / 1000)
        a[i : i + 96] += loud * np.where(np.arange(96) % 2, 1, -1) * np.exp(-np.arange(96) / 30)
    return a


@pytest.fixture
def read(monkeypatch, tmp_path, saved_swing):
    """read(clicks, **changes) analyzes the saved swing with those sounds and changed pose numbers."""

    def run(clicks=(), **changes):
        monkeypatch.setattr(video, "read_audio", lambda p: sound(clicks) if clicks else None)
        cache = tmp_path / "pose.npz"
        np.savez(cache, **{**saved_swing, **changes})
        return pipeline.analyze_clip("no-such-clip.mov", stride=1, cache=str(cache))

    return run


def test_a_real_swing_gets_its_phases_measurements_and_score(read):
    """The saved swing gives the same setup, top and measurements as when it was first analyzed."""
    first = json.load(open(SAVED.replace("_pose_s1.npz", ".json")))
    r = read()
    assert r["events"]["address"] == first["events"]["address"]
    assert r["events"]["top"] == first["events"]["top"]
    assert abs(r["events"]["impact"] - first["events"]["impact"]) <= 3  # from the body alone, not the sound
    assert len(r["metrics"]) == 13
    for key in ("hip_bend", "knee_bend", "spine_change_top", "trail_elbow_top"):
        assert r["metrics"][key] == first["metrics"][key]
    assert r["score"]["fix_first"] and not r["lefty"] and r["impact_source"] == "pose"


def test_the_sound_of_the_ball_sets_impact(read, saved_swing):
    """Impact is the click, less the time the sound needs to reach the phone."""
    r = read([(4030.0, 0.5)])
    assert r["impact_source"] == "audio"
    want = 4030.0 - video.sound_delay_ms(3.5)
    assert abs(saved_swing["ts"][r["events"]["impact"]] - want) <= 17  # one frame at 60 fps


def test_the_first_click_wins_over_a_louder_echo(read):
    """A ball hitting a simulator screen is a second, louder click; the first one is the strike."""
    assert read([(4030.0, 0.5), (4080.0, 0.9)])["events"] == read([(4030.0, 0.5)])["events"]


def test_a_sound_far_from_the_swing_is_ignored(read):
    """Someone else's shot two seconds later doesn't move impact."""
    r = read([(6000.0, 0.9)])
    assert r["impact_source"] == "pose"


def test_a_left_hander_gets_the_same_numbers(read, saved_swing):
    """The mirror image of a swing scores the same as the swing."""
    W = int(saved_swing["wh"][0])
    left, right = read(px=data.mirror(saved_swing["px"], W)), read()
    assert left["lefty"] and left["events"] == right["events"]
    assert left["metrics"] == pytest.approx(right["metrics"], abs=0.002)


def test_a_small_golfer_gets_the_same_numbers(saved_swing):
    """Lengths are in torso lengths, so standing further from the phone changes nothing."""
    ev = {"address": 172, "top": 226, "impact": 241}
    px = saved_swing["px"]
    assert metrics.compute(px * 0.4, ev) == pytest.approx(metrics.compute(px, ev), abs=0.002)


def test_videos_that_miss_part_of_the_swing_say_so(read, saved_swing):
    """Starting mid-swing, stopping at impact and nobody in the picture each give their own reason."""
    part = lambda a, b: {k: saved_swing[k][a:b] for k in ("px", "idx", "ts")}
    assert read(**part(200, 580))["error"] == pipeline.TIMING_ERRORS[0]
    assert read(**part(0, 244))["error"] == pipeline.TIMING_ERRORS[1]
    empty = saved_swing["px"].copy()
    empty[:300] = np.nan
    assert read(px=empty)["error"] == "no golfer found in most frames"


def test_a_few_missing_frames_are_filled_in(read, saved_swing):
    """Frames the model lost for a moment don't change the phases by more than a frame."""
    px = saved_swing["px"].copy()
    px[[100, 101, 205, 206, 300]] = np.nan
    gaps, full = read(px=px), read()
    assert gaps["missing"] > 0
    assert all(abs(gaps["events"][k] - full["events"][k]) <= 1 for k in full["events"])


def test_a_clap_lines_up_sound_and_picture(monkeypatch):
    """The clap video gives how late the sound runs."""
    ts = np.arange(120) * 1000 / 60
    px = np.zeros((120, 33, 3))
    px[:, 16, 0] = np.interp(np.arange(120), [0, 50, 60, 119], [200, 200, 0, 0])  # hands meet at frame 60
    monkeypatch.setattr(video, "run_pose", lambda *a, **k: (px, None, None, ts, (1, 1), 60.0, None))
    monkeypatch.setattr(
        video, "read_audio", lambda p: sound([(1000 + video.sound_delay_ms(3.5) + 40, 0.5)], 2)
    )
    assert pipeline.calibrate_clap("clap.mov") == pytest.approx(40, abs=17)  # one frame
    monkeypatch.setattr(video, "read_audio", lambda p: None)
    assert pipeline.calibrate_clap("clap.mov") is None


@pytest.fixture
def no_model(monkeypatch, drawn_swing):
    """The pose model answers with the numbers the video was drawn from."""
    v = drawn_swing
    pose = (v["px"], None, v["idx"], v["ts"], v["wh"], v["fps"], np.full((len(v["px"]), 33, 3), np.nan))
    monkeypatch.setattr(video, "run_pose", lambda *a, **k: pose)


def test_analyze_writes_a_whole_session(no_model, monkeypatch, tmp_path, drawn_swing):
    """python analyze.py <session>: a video in, and out come the scores, photos, plan, report and history."""
    clips = tmp_path / "2027-01-02" / "clips"
    clips.mkdir(parents=True)
    for n in (1, 2):
        shutil.copy(drawn_swing["path"], clips / f"swing{n}.mp4")
    args = ["analyze.py", str(clips.parent), "--no-clap", "--no-framing", "--no-3d", "--jobs", "1"]
    monkeypatch.setattr(sys, "argv", args)
    analyze.main()
    s = json.load(open(clips.parent / "session.json"))
    assert s["swing_count"] == 2 and s["score"]["fix_first"] and s["plan"]
    assert {"club_plane_back", "club_plane_down"} <= {m["key"] for m in s["score"]["metrics"]}
    assert {"setup", "top", "impact", "plane_back", "plane_down"} == set(s["images"])
    assert all((clips.parent / "images" / f).stat().st_size > 1000 for f in s["images"].values())
    assert (clips.parent / "report.html").exists()
    history = json.load(open(tmp_path / "history.json"))
    assert [(h["session"], h["swings"]) for h in history] == [("2027-01-02", 2)]


def test_checkin_scores_one_measurement(no_model, monkeypatch, tmp_path, drawn_swing):
    """python checkin.py: the swing check measures only what the session works on."""
    out = tmp_path / "check"
    out.mkdir()
    monkeypatch.setattr(sys, "argv", ["checkin.py", str(out), "hip_bend", drawn_swing["path"]])
    runpy.run_path(os.path.join(ROOT, "checkin.py"), run_name="__main__")
    r = json.load(open(out / "result.json"))
    u, _ = scoring.urgency(r["value"], scoring.load_ranges()["hip_bend"])
    assert r["metric"] == "hip_bend" and r["urgency"] == scoring.round_score(u)
    assert sorted(r["visual"]["images"]) == ["impact", "setup", "top"]
