"""Tempo: how long the backswing takes compared with the downswing. Shown to the golfer, never scored.

A ratio, so slow-motion video gives the same answer as normal video. The tour range (data/tempo.json) comes
from GolfDB's hand-labelled frames (tools/reference/build_tempo.py). The people who labelled them start the
backswing a little earlier than the app does, which makes the tour numbers slightly high: a guide, not a score.
"""


def ratio(event_ms: dict[str, float], start: str = "takeaway") -> float | None:
    """Backswing time / downswing time, or None when a time is missing or out of order."""
    try:
        back, down = event_ms["top"] - event_ms[start], event_ms["impact"] - event_ms["top"]
    except (KeyError, TypeError):
        return None
    return round(back / down, 2) if back > 0 and down > 0 else None
