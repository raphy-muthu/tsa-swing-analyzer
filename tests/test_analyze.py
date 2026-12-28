"""Unit tests for how analyze.py runs the swings, with the pose model replaced (no video needed)."""

import argparse
import os

import numpy as np

import analyze
from swing import world


def fake_result():
    """The parts of analyze_clip()'s result that world.export reads: 100 frames of a standing golfer."""
    body = np.zeros((100, 33, 3))
    body[:, :, 1] = np.linspace(-0.9, 0.9, 33)  # y is down
    body[:, [27, 29, 31], 2] = 0.2  # lead foot toward the target
    body[:, [28, 30, 32], 2] = -0.2
    body[:, [31, 32], 0] = 0.2  # toes toward the ball
    px = np.zeros((100, 33, 2))
    px[:, [15, 16], 1] = 100 - np.arange(100)[:, None]  # hands still rising at the last frame
    return {
        "_body": body,
        "_px": px,
        "_idx": np.arange(200, 300),  # the pose pass started at video frame 200
        "events": {"address": 20, "top": 50, "impact": 70},
        "event_frames": {"address": 220, "top": 250, "impact": 270},
        "stride": 1,
        "fps": 60.0,
        "lefty": False,
        "clip_base": "swing",
    }


def test_3d_reuses_the_pose_pass(monkeypatch):
    """The 3D figure comes from the first pose pass; only a result without one runs the model again."""
    calls = []
    r = fake_result()

    def second_pass(path, model, f0, f1, stride):
        calls.append((f0, f1))
        keep = (r["_idx"] >= f0) & (r["_idx"] <= f1)
        return r["_body"][keep], r["_idx"][keep]

    monkeypatch.setattr(world, "world_pose", second_pass)
    doc = world.export("x.mp4", r, r["_px"], "model")
    assert calls == []
    assert doc["events"] == {"address": 15, "top": 45, "impact": 65, "finish": 94, "real_fps": 60.0}

    old = world.export("x.mp4", {**r, "_body": None}, r["_px"], "model")
    assert calls == [(205, 299)]
    assert old["frames"] == doc["frames"]


def test_two_swings_run_in_their_own_processes(tmp_path, capfd):
    """Both swings come back in filming order, each with its error, and progress counts up to the total."""
    clips = []
    for name in ("one.mp4", "two.mp4"):
        clips.append(str(tmp_path / name))
        open(clips[-1], "w").write("not a video")
    os.makedirs(tmp_path / "results")
    a = argparse.Namespace(
        model="none.task", distance=3.5, stride=None, fast=False, no_3d=True, jobs=2, club="driver"
    )
    results = analyze.analyze_all(clips, str(tmp_path), a, 0.0, {})
    assert [(r["swing_no"], r["clip_base"]) for r in results] == [(1, "one"), (2, "two")]
    assert all("error" in r for r in results)
    out = capfd.readouterr().out
    assert [out.index(f"[{n}/2]") for n in (0, 1, 2)] == sorted(out.index(f"[{n}/2]") for n in (0, 1, 2))
