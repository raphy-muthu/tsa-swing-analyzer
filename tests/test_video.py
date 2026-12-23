"""Unit tests for reading fewer frames (swing/video.py, swing/pipeline.py), with the video and model replaced."""

import numpy as np

from swing import pipeline, video


def test_skipped_frames_are_filled_from_both_sides():
    """A skipped frame lands between its neighbours; one next to a frame with no golfer stays empty."""
    rows = [np.array([[0.0, 10.0]]), None, np.array([[4.0, 20.0]]), None, np.array([[np.nan, np.nan]])]
    out = video.fill_skipped(rows)
    assert out[1].tolist() == [[2.0, 15.0]]
    assert out[2].tolist() == [[4.0, 20.0]]
    assert np.isnan(out[3]).all() and np.isnan(out[4]).all()


class FakeVideo:
    """cv2.VideoCapture for a clip with a given frame rate."""

    def __init__(self, fps):
        self.fps = fps

    def get(self, prop):
        return self.fps

    def release(self):
        pass


def test_only_fast_clips_skip_frames(monkeypatch):
    """120 and 240 fps clips read the downswing in full and skip elsewhere; 60 fps clips and clips with
    no impact sound read every frame."""
    fps = {"slomo.mov": 240.0, "phone.mov": 120.0, "normal.mov": 59.94, "webcam.webm": 1000.0}
    monkeypatch.setattr(pipeline.cv2, "VideoCapture", lambda p: FakeVideo(fps[p]))
    assert pipeline.fast_part("slomo.mov", 2, 3000) == (2450, 3060)
    assert pipeline.fast_part("phone.mov", 1, 3000) == (2450, 3060)
    assert pipeline.fast_part("normal.mov", 1, 3000) is None
    assert pipeline.fast_part("webcam.webm", 1, 3000) is None
    assert pipeline.fast_part("phone.mov", 1, None) is None
