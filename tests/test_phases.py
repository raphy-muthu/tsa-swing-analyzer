"""Unit tests for swing/phases.py on a synthetic swing, so the expected frames are known exactly.

The fake golfer stands still with shoulders and hips fixed; only the wrists move, following the
hand-height shape every swing has: still at setup, up to the top, sharply down to impact, up again.
"""

import numpy as np

from swing.phases import detect_phases
from swing.signals import hand_signals, torso_len

ADDRESS_END, TOP, IMPACT, N = 40, 90, 110, 150
HIP_Y, TORSO = 600.0, 200.0  # pixels; image y points down


def hand_height(f):
    """Hands' height above the hips in torso lengths at frame f."""
    if f <= ADDRESS_END:
        return -0.6  # hanging below the hips at setup
    if f <= TOP:  # backswing: smooth rise to the top
        t = (f - ADDRESS_END) / (TOP - ADDRESS_END)
        return -0.6 + 2.0 * (1 - np.cos(np.pi * t)) / 2
    if f <= IMPACT:  # downswing: fast drop, a bit lower than address
        t = (f - TOP) / (IMPACT - TOP)
        return 1.4 - 2.1 * t
    t = (f - IMPACT) / (N - 1 - IMPACT)  # follow-through
    return -0.7 + 2.3 * np.sin(np.pi / 2 * t)


def fake_swing():
    px = np.zeros((N, 33, 2))
    px[:, [11, 12]] = [300.0, HIP_Y - TORSO]  # shoulders
    px[:, [23, 24]] = [300.0, HIP_Y]  # hips
    for f in range(N):
        y = HIP_Y - hand_height(f) * TORSO
        x = 300.0 + 40 * np.sin(np.pi * min(f, TOP) / TOP) if f > ADDRESS_END else 300.0
        px[f, [15, 16]] = [x, y]  # wrists
    return px


def test_torso_length_is_shoulder_to_hip():
    """Torso length is the shoulder-to-hip distance of the fake swing."""
    assert torso_len(fake_swing()) == TORSO


def test_hand_height_is_in_torso_lengths_above_the_hips():
    """Hand height is measured in torso lengths above the hips."""
    h = hand_signals(fake_swing())["height"]
    assert abs(h[20] - hand_height(20)) < 1e-6  # flat stretch: smoothing changes nothing


def test_phases_land_on_the_right_frames():
    """Address, takeaway, top and impact are found within a few frames of the truth."""
    ev = detect_phases(fake_swing(), impact_offset=0)
    assert abs(ev["impact"] - IMPACT) <= 1
    assert abs(ev["top"] - TOP) <= 2
    # once the hands start moving; smoothing (11 frames) spreads the first motion up to 5 frames earlier
    assert ADDRESS_END - 5 <= ev["takeaway"] <= ADDRESS_END + 5
    assert ev["address"] <= ev["takeaway"]


def test_order_is_always_address_takeaway_top_impact():
    """The four phases always come in swing order."""
    ev = detect_phases(fake_swing(), impact_offset=0)
    assert ev["address"] <= ev["takeaway"] < ev["top"] < ev["impact"]


def test_golfdb_offset_moves_only_impact():
    """The GolfDB impact offset shifts impact only, not the other phases."""
    a = detect_phases(fake_swing(), impact_offset=0)
    b = detect_phases(fake_swing(), impact_offset=3)
    assert b["impact"] == a["impact"] + 3
    assert (b["top"], b["takeaway"], b["address"]) == (a["top"], a["takeaway"], a["address"])


def test_a_waggle_dip_before_the_swing_is_not_impact():
    """A hand dip during the waggle at setup is not taken as impact."""
    px = fake_swing()
    px[15:20, [15, 16], 1] += 0.5 * TORSO  # hands dip at setup (waggle)
    assert abs(detect_phases(px, impact_offset=0)["impact"] - IMPACT) <= 1
