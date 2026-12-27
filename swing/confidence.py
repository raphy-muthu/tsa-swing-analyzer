"""How far to trust one swing's numbers: high, medium or low, with what to change next time.

The scores say how the swing compares with the pros. This says how good the video was. It reads only what is
saved with every swing, so swings analyzed before this existed get a label too. These are rules of thumb
from how the engine works, not a measured error rate.

web/src/engine/confidence.js is the same code for the browser; the fixtures keep the two equal.
"""

import math

POINTS = (11, 12, 23, 24, 27, 28)  # both shoulders, hips and ankles (MediaPipe landmarks)

# Sideways gap between the ankles at setup, in torso lengths, when the camera is 20 and 30 degrees off the
# target line. Measured by turning the median pro's 3D setup (data/pro_3d.json): straight behind is 0.04.
# Low side: the phone is too far behind the golfer's back. High side: too far round to the front.
ANGLE_OK = (-0.21, 0.28)
ANGLE_USABLE = (-0.34, 0.40)
MIN_TORSO_PX = 60  # smaller than this, one pixel of pose error is over 1.5% of a torso
MIN_FPS = 50  # at 30 frames a second impact can be missed by 17 ms, when the hands move fastest
MAX_MISSING = 0.1  # share of frames with no body found (analysis refuses a swing above 0.3)

REASONS = {
    "angle": "The camera wasn't straight behind your hands.",
    "sound": "No ball sound, so impact is estimated from your hands.",
    "fps": "Slow frame rate. Film in slow motion if your phone can.",
    "size": "You're small in the picture. Move the phone closer.",
    "missing": "Your body was hidden in some frames.",
    "agree": "Your swings didn't all show the same fault.",
}


def ankle_gap(points: list, width: float, height: float) -> tuple[float, float] | None:
    """(sideways ankle gap in torso lengths, torso length in pixels) at setup, or None if a point is missing.

    points: 33 [x, y] pairs as a share of a picture `width` x `height` pixels. The same for left-handers:
    mirroring flips the sign and swaps the feet, so it cancels out."""
    need = [points[i] if points and i < len(points) else None for i in POINTS]
    if any(p is None for p in need):
        return None
    sh1, sh2, hp1, hp2, an1, an2 = need
    torso = math.hypot(
        (sh1[0] + sh2[0] - hp1[0] - hp2[0]) / 2 * width, (sh1[1] + sh2[1] - hp1[1] - hp2[1]) / 2 * height
    )
    return ((an1[0] - an2[0]) * width / torso, torso) if torso else None


def of_swing(doc: dict) -> dict | None:
    """{"level": "high" | "medium" | "low", "reasons": [text]} for one saved swing (results/<clip>.json).

    One thing wrong is medium; two, or a camera more than 30 degrees off, is low."""
    if not doc or not doc.get("score"):
        return None
    issues, bad_angle = [], False
    box = (doc.get("crops") or {}).get("setup")
    got = None
    if box:
        got = ankle_gap((doc.get("keypoints") or {}).get("setup"), box[2] - box[0], box[3] - box[1])
    if got:
        gap, torso = got
        if not ANGLE_OK[0] <= gap <= ANGLE_OK[1]:
            issues.append("angle")
            bad_angle = not ANGLE_USABLE[0] <= gap <= ANGLE_USABLE[1]
        if torso < MIN_TORSO_PX:
            issues.append("size")
    if doc.get("impact_source") != "audio":
        issues.append("sound")
    if doc.get("fps") and doc["fps"] / (doc.get("stride") or 1) < MIN_FPS:
        issues.append("fps")
    if (doc.get("missing") or 0) > MAX_MISSING:
        issues.append("missing")
    return _label(issues, bad_angle)


def of_session(typical: dict, swings: list[dict]) -> dict | None:
    """The label for a session: its most typical swing's, one step lower when the swings disagree on what
    to fix first."""
    label = of_swing(typical)
    if label is None or len(swings) < 2:
        return label
    firsts = {(s["score"].get("fix_first") or {}).get("key") for s in swings if s.get("score")}
    if len(firsts) < 2:
        return label
    step = {"high": "medium", "medium": "low", "low": "low"}
    return {"level": step[label["level"]], "reasons": [*label["reasons"], REASONS["agree"]]}


def _label(issues: list[str], severe: bool) -> dict:
    """Count of issues -> level, with the texts to show."""
    level = "high" if not issues else "low" if severe or len(issues) > 1 else "medium"
    return {"level": level, "reasons": [REASONS[i] for i in issues]}
