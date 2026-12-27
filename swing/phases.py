"""Find address, top and impact from pose alone.

Hand height over a swing always has the same shape:
  flat (setup) -> rise (backswing) -> peak (top) -> sharp drop into a deep V (impact)
  -> rise again (follow-through).
Settings were tuned on half the GolfDB swings and checked on the other half.
"""

import numpy as np

from .signals import hand_signals

TOP_WIN, TOP_EPS = 15, 0.01  # heavier smoothing; top = last frame within 0.01 torso of the peak
IMPACT_WIN = 11
GOLFDB_IMPACT_OFFSET = 3  # hands bottom out ~3 frames before club-ball contact in GolfDB's
# TV slow-mo. Frame counts depend on playback speed, so this does
# NOT carry over to phone video: use the impact sound there.
TAKEAWAY_FRAC = 0.15  # takeaway starts when hand speed passes 15% of peak backswing speed
STILL_WIN = 9  # frames averaged when searching for the stillest setup frame


def find_impact(h: np.ndarray) -> int:
    """Deepest V: a low point with high hands both before it (top) and after it (finish)."""
    before = np.maximum.accumulate(h)  # highest the hands have been up to each frame
    after = np.maximum.accumulate(h[::-1])[::-1]  # highest they will be from each frame on
    # How deep the V is at each frame: the lower of the two walls minus the hand height. A dip
    # during the waggle has no high wall on its left, so it can't win; impact has both.
    return int(np.argmax(np.minimum(before, after) - h))


def find_top(h: np.ndarray, impact: int) -> int:
    """Top of the backswing: the LAST frame before impact where the hands are within TOP_EPS of
    their highest point. The hands hover near the top for a few frames; the swing changes
    direction at the end of that hover, so the last frame is the real transition."""
    seg = h[: impact + 1]
    return int(np.nonzero(seg >= seg.max() - TOP_EPS)[0][-1])


def find_takeaway(speed: np.ndarray, top: int, impact: int) -> int:
    """Takeaway = when the hands start MOVING, not rising: filmed from behind, the hands first
    travel back and barely rise. Walk back from the fastest backswing frame until hand speed
    drops under TAKEAWAY_FRAC of that peak."""
    if top < 3:
        return 0
    # backswing takes ~3x the downswing (tour tempo); look back 4x to stay clear of pre-shot moves
    lo = max(0, top - 4 * max(impact - top, 1))
    peak_i = lo + int(np.argmax(speed[lo : top + 1]))
    thr = TAKEAWAY_FRAC * speed[peak_i]
    i = peak_i
    while i > 0 and speed[i] > thr:
        i -= 1
    return i


def find_address(speed: np.ndarray, takeaway: int, top: int) -> int:
    """Stillest stretch before takeaway: setup posture without waggles."""
    lo = max(0, takeaway - int(1.0 * (top - takeaway)))
    if takeaway <= lo:
        return takeaway
    k = np.convolve(speed, np.ones(STILL_WIN) / STILL_WIN, "same")
    return lo + int(np.argmin(k[lo : takeaway + 1]))


def detect_phases(px: np.ndarray, impact_offset: int = GOLFDB_IMPACT_OFFSET) -> dict[str, int]:
    """Frame numbers of address, takeaway, top and impact from pose keypoints alone.

    px: (frames, 33, 2+) MediaPipe landmarks in pixels. impact_offset: frames added to the hands'
    low point to reach club-ball contact (GolfDB only; phone clips pass 0 and use the sound).
    Impact uses light smoothing so the V stays sharp; the top uses heavier smoothing because the
    hands move slowly there and jitter would move the peak. Top and takeaway are searched before
    the hands' low point, not the offset impact frame."""
    h_imp = hand_signals(px, IMPACT_WIN)
    impact = min(len(px) - 1, find_impact(h_imp["height"]) + impact_offset)
    h_top = hand_signals(px, TOP_WIN)["height"]
    top = find_top(h_top, impact - impact_offset)
    takeaway = find_takeaway(h_imp["speed"], top, impact - impact_offset)
    address = find_address(h_imp["speed"], takeaway, top)
    return {"address": address, "takeaway": takeaway, "top": top, "impact": impact}
