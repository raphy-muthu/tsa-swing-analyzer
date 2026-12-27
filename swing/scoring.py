"""Urgency scores, 1 (matches the pros) to 10 (far outside the pro range).

For each metric the pro range is the 15th-85th percentile band.
  middle 70% of pros (p15-p85)      : 1 at the median -> 3 at the edge
  outer pros (p2.5-p15, p85-p97.5)   : 3 -> 6
  beyond almost every pro            : 6 -> 10 (10 = one band width past the p2.5/p97.5 pro)
Distance outside is reduced by the metric's measurement noise first, so pose jitter alone
can't push a score up. Phase score = the worst metric in that phase: one bad fault is the
thing to fix, and averaging would hide it.
"""

import json
import math
import os

ROOT = os.path.join(os.path.dirname(__file__), "..", "data")

# name, phase, unit, what "too low" and "too high" mean, priority (lower = fix first when tied:
# setup errors cause swing errors, and early extension drives spine/head loss)
METRICS = {
    "hip_bend": ("Hip bend", "setup", "°", "too upright at address", "bent over too far", 1),
    "knee_bend": ("Knee bend", "setup", "°", "legs too straight", "squatting too much", 2),
    "hip_depth": ("Hip depth", "setup", "torso", "hips not back enough", "hips pushed too far back", 3),
    "chest_over_toes": (
        "Chest over toes",
        "setup",
        "torso",
        "chest behind the toes",
        "chest too far over the toes",
        4,
    ),
    "hand_reach": ("Hand reach", "setup", "torso", "hands too close to body", "reaching for the ball", 5),
    "hand_height": ("Hand height", "setup", "torso", "hands too low", "hands too high", 6),
    "spine_change_top": (
        "Spine angle at top",
        "top",
        "°",
        "standing up in the backswing",
        "bending over more in the backswing",
        8,
    ),
    "trail_elbow_top": (
        "Trail elbow at top",
        "top",
        "torso",
        "trail elbow pinned low",
        "flying trail elbow",
        9,
    ),
    "trail_knee_change_top": (
        "Trail knee at top",
        "top",
        "°",
        "trail knee straightening",
        "trail knee bending more",
        10,
    ),
    "early_extension": (
        "Early extension",
        "impact",
        "torso",
        "hips moving away from ball",
        "hips thrusting toward ball",
        7,
    ),
    "spine_change_impact": (
        "Spine angle at impact",
        "impact",
        "°",
        "standing up through impact",
        "bending over more at impact",
        11,
    ),
    "head_rise_impact": ("Head height at impact", "impact", "torso", "head dropping", "head rising", 12),
    "head_toward_ball_impact": (
        "Head in/out at impact",
        "impact",
        "torso",
        "head moving away from ball",
        "head moving toward ball",
        13,
    ),
    # From the club shaft (swing/club.py), not the pose; missing when the club can't be seen.
    "club_plane_back": (
        "Club plane going back",
        "top",
        "°",
        "club too flat going back",
        "club too steep going back",
        14,
    ),
    "club_plane_down": (
        "Club plane coming down",
        "impact",
        "°",
        "club stuck under the plane",
        "club coming over the top",
        7.5,
    ),
}
OPTIONAL = {"club_plane_back", "club_plane_down"}
PHASES = ("setup", "top", "impact")

RANK_DISCOUNT = {("trail_elbow_top", 1): 1, ("trail_elbow_top", -1): 3}
STYLE_NOTES = {
    "trail_elbow_top": "Many good players swing this way. Work on it only if nothing bigger is flagged."
}


def load_ranges() -> dict[str, dict]:
    """Tour percentiles per metric (p2_5, p15, p50, p85, p97_5, noise) from data/ranges.json,
    built from the 193 GolfDB swings by tools/reference/build_ranges.py."""
    return json.load(open(os.path.join(ROOT, "ranges.json")))


def round_score(u: float) -> int:
    """Whole-number score with halves rounded up, like Math.round in the app. Python's round() sends 4.5
    to 4, so the same swing could read 4 in a report and 5 on the phone."""
    return math.floor(u + 0.5)


def urgency(v: float, r: dict) -> tuple[float, int]:
    """1-3 inside the middle 70% of pros, 3-6 in the outer pros (2.5th-15th / 85th-97.5th
    percentile), 6-10 beyond almost every pro: 10 = one full band width past the most
    extreme 2.5% of pros. Returns (score, side): side -1 too low, +1 too high, 0 fine."""
    lo, mid, hi = r["p15"], r["p50"], r["p85"]  # the middle 70% of pros
    xlo, xhi, noise = r["p2_5"], r["p97_5"], r.get("noise", 0)
    width = max(hi - lo, 1e-9)
    if lo <= v <= hi:
        # inside the pro band: 1 at the median, 3 at its edge (each side scaled on its own, since
        # the median is rarely in the exact middle of the band)
        half = (mid - lo) if v < mid else (hi - mid)
        return 1 + 2 * min(1.0, abs(v - mid) / max(half, 1e-9)), 0
    side = -1 if v < lo else 1
    edge, extreme = (lo, xlo) if side < 0 else (hi, xhi)
    out = max(0.0, abs(v - edge) - noise)  # how far outside, minus pose jitter
    span = max(abs(extreme - edge), 1e-9)
    if out <= span:  # among the outer 15% of pros: 3 -> 6
        return 3 + 3 * out / span, side
    # past nearly every pro: 6 -> 10, reaching 10 one band width further out
    return min(10.0, 6 + 4 * (out - span) / width), side


def score(m: dict[str, float], ranges: dict[str, dict] | None = None) -> dict:
    """m: dict from metrics.compute. Returns per-metric, per-phase and overall urgency."""
    ranges = ranges or load_ranges()
    items = []
    for k, (label, phase, unit, low_txt, high_txt, prio) in METRICS.items():
        if k not in m or m[k] is None or k not in ranges:  # club metrics: only when the club was seen
            continue
        u, side = urgency(m[k], ranges[k])
        r = ranges[k]
        items.append(
            {
                "key": k,
                "label": label,
                "phase": phase,
                "unit": unit,
                "value": m[k],
                "p15": r["p15"],
                "p50": r["p50"],
                "p85": r["p85"],
                "urgency": round_score(u),
                "urgency_raw": round(u, 2),
                "priority": prio,
                "issue": None if side == 0 else (low_txt if side < 0 else high_txt),
            }
        )
    # Ranking for "fix first" discounts swing styles that aren't recognized faults (TPI): a
    # flying trail elbow is "not necessarily a fault" (-1); a pinned-low elbow isn't on TPI's
    # list at all (-3). The displayed urgency stays honest; only the priority changes.
    for i in items:
        d = RANK_DISCOUNT.get(
            (i["key"], -1 if i["value"] < i["p15"] else 1 if i["value"] > i["p85"] else 0), 0
        )
        i["rank_urgency"] = max(1, i["urgency"] - d)
        i["style_note"] = STYLE_NOTES.get(i["key"]) if d else None
    # Phase and overall scores use the style-adjusted number, so a pinned-low elbow (not a fault)
    # doesn't make the whole swing read as a 6 while the coach says nothing is wrong.
    phases = {p: max(i["rank_urgency"] for i in items if i["phase"] == p) for p in PHASES}
    ranked = sorted([i for i in items if i["urgency"] > 3], key=lambda i: (-i["rank_urgency"], i["priority"]))
    return {
        "metrics": items,
        "phases": phases,
        "overall": max(phases.values()),
        "fix_first": ranked[0] if ranked else None,
        "ranked": [i["key"] for i in ranked],
    }
