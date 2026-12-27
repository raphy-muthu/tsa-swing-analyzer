"""Swing metrics from down-the-line 2D pose (right-handed after mirroring).

Frame conventions for a right-hander filmed down-the-line: the golfer faces +x (toward the
ball), image y points DOWN. The trail side (right) faces the camera, so trail-side
landmarks are the reliable ones. Lengths are in torso lengths (L, measured at address) so
golfers of any size and any camera distance compare directly. Angles in degrees.
"""

import numpy as np

NOSE, L_SH, R_SH, R_EL, R_WR, L_WR = 0, 11, 12, 14, 16, 15
L_HIP, R_HIP, R_KNEE, R_ANK, L_ANK, R_TOE, L_TOE = 23, 24, 26, 28, 27, 32, 31


def _mid(p, a, b):
    """Midpoint of landmarks a and b (x, y)."""
    return (p[a, :2] + p[b, :2]) / 2


def _angle(a, b, c):
    """Interior angle at b, degrees."""
    u, v = a - b, c - b
    return float(np.degrees(np.arccos(np.clip(u @ v / (np.linalg.norm(u) * np.linalg.norm(v)), -1, 1))))


def spine_tilt(p: np.ndarray) -> float:
    """Forward bend: angle of hip-mid -> shoulder-mid from vertical. 0 = standing straight."""
    d = _mid(p, L_SH, R_SH) - _mid(p, L_HIP, R_HIP)
    return float(np.degrees(np.arctan2(d[0], -d[1])))


def knee_flex(p: np.ndarray) -> float:
    """Trail knee: 0 = straight leg."""
    return 180 - _angle(p[R_HIP, :2], p[R_KNEE, :2], p[R_ANK, :2])


def compute(px: np.ndarray, ev: dict[str, int]) -> dict[str, float]:
    """ev: dict with address, top, impact frame numbers."""
    A, T, I = (px[ev[k]] for k in ("address", "top", "impact"))
    sh = lambda p: _mid(p, L_SH, R_SH)
    hip = lambda p: _mid(p, L_HIP, R_HIP)
    L = float(np.linalg.norm(sh(A) - hip(A)))
    ank_x = (A[R_ANK, 0] + A[L_ANK, 0]) / 2
    toe_x = (A[R_TOE, 0] + A[L_TOE, 0]) / 2
    hands = lambda p: _mid(p, L_WR, R_WR)
    m = {
        # ---- setup posture (address)
        "hip_bend": spine_tilt(A),
        "knee_bend": knee_flex(A),
        "hip_depth": (ank_x - hip(A)[0]) / L,  # hips sitting back behind ankles
        "chest_over_toes": (sh(A)[0] - toe_x) / L,  # + = shoulders out past toes
        "hand_reach": (hands(A)[0] - sh(A)[0]) / L,  # + = hands out in front of shoulders
        "hand_height": (hip(A)[1] - hands(A)[1]) / L,  # + = hands above hip level
        # ---- dynamic (change from address)
        "spine_change_top": spine_tilt(T) - spine_tilt(A),  # - = standing up
        "spine_change_impact": spine_tilt(I) - spine_tilt(A),
        "head_rise_impact": (A[NOSE, 1] - I[NOSE, 1]) / L,  # + = head moved up
        "head_toward_ball_impact": (I[NOSE, 0] - A[NOSE, 0]) / L,
        "early_extension": (hip(I)[0] - hip(A)[0]) / L,  # + = hips moved toward ball
        "trail_elbow_top": (T[R_SH, 1] - T[R_EL, 1]) / L,  # + = elbow above trail shoulder
        "trail_knee_change_top": knee_flex(T) - knee_flex(A),  # - = trail knee straightening
    }
    return {k: round(float(v), 3) for k, v in m.items()}
