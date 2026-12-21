"""Score detect_phases against GolfDB labels on every reference swing.

top / impact: frame error vs label.
address: GolfDB's address label is "golfer set up", anywhere in the still period, so a
frame error is meaningless. Instead: correct if the hands barely moved between the label
and our frame (same posture), measured in torso lengths."""

import numpy as np

from swing import data, signals
from swing.phases import detect_phases

TOL = 5
rows = []
IDS = data.all_ids()
for k, cid in enumerate(IDS):
    s = data.load(cid)
    px = s["px"]
    ev = s["events"]
    det = detect_phases(px)
    sig = signals.hand_signals(px)
    a, b = sorted((det["address"], ev["address"]))
    hands = np.stack([sig["x"], sig["height"]], 1)
    drift = np.linalg.norm(hands[a : b + 1] - hands[a], axis=1).max()
    rows.append((cid, k % 2, det["top"] - ev["top"], det["impact"] - ev["impact"], drift, det, ev))


def report(rs, label):
    """Print how often detected top and impact land within 3, TOL and 10 frames of GolfDB's labels,
    and how often the detected address has the same posture as the labelled one."""
    top = np.array([r[2] for r in rs])
    imp = np.array([r[3] for r in rs])
    dr = np.array([r[4] for r in rs])
    print(f"--- {label}: {len(rs)} swings")
    for name, e in [("top", top), ("impact", imp)]:
        print(
            f"{name:7s} within ±3: {np.mean(abs(e) <= 3):.0%}  ±{TOL}: {np.mean(abs(e) <= TOL):.0%}  "
            f"±10: {np.mean(abs(e) <= 10):.0%}  median err {np.median(e):+.0f}"
        )
    print(f"address same posture (hand drift < 0.2 torso): {np.mean(dr < 0.2):.0%}")


report([r for r in rows if r[1] == 1], "held-out half (honest score)")
report(rows, "all")
print("worst top:", sorted([(r[0], r[2]) for r in rows], key=lambda x: -abs(x[1]))[:8])
print("worst impact:", sorted([(r[0], r[3]) for r in rows], key=lambda x: -abs(x[1]))[:8])
print("worst address:", sorted([(r[0], round(float(r[4]), 2)) for r in rows], key=lambda x: -x[1])[:8])
