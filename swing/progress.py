"""Did the fix last? The retest that opens a range session, and each fault's trend over time.

The check swing in the middle of a session shows whether the fix works right after practice. The retest shows
whether it lasted: the swings filmed at the start of the next session measure the last fault again. Nothing
extra is filmed.

These functions work on "rows", one per range session that was practiced, oldest first (routes/common.py
range_rows, and rangeRows in web/src/local/server.js):
  {session, focus: {metric, label, family, urgency} or None, start_rung, club, drills: [names],
   check: {urgency, value, passed} or None, retest: retest() or None}
"""

import datetime
import re

from .range import SETUP_FAMILIES

HELD_DROP = 2  # this much better than when the work started counts as holding, even above the pro range
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")


def natural(name: str) -> list[int | str]:
    """Sort key that puts range2 before range10."""
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", name)]


def days_between(a: str, b: str) -> int:
    """Whole days from session name `a` to session name `b` (both start with a date)."""
    da, db = (datetime.date.fromisoformat(DAY.match(x).group()) for x in (a, b))
    return (db - da).days


def first_urgency(rows: list[dict]) -> int:
    """The score of the last row's fault when it first became the focus, going back while it stayed the focus."""
    metric, start = rows[-1]["focus"]["metric"], rows[-1]["focus"]["urgency"]
    for r in reversed(rows):
        if not r["focus"] or r["focus"]["metric"] != metric:
            break
        start = r["focus"]["urgency"]
    return start


def due(rows: list[dict]) -> dict | None:
    """What the next range session will retest: the fault of the last practiced session, or None."""
    if not rows or not rows[-1]["focus"]:
        return None
    r, f = rows[-1], rows[-1]["focus"]
    check = r.get("check")
    return {
        "metric": f["metric"],
        "label": f["label"],
        "family": f["family"],
        "from": r["session"],
        "start": first_urgency(rows),
        "last": check["urgency"] if check else f["urgency"],
        "passed_before": bool(check and check["passed"]),
        "club": r.get("club") or "driver",
    }


def retest(rows: list[dict], urgency: int, session: str, club: str | None = None) -> dict | None:
    """The retest result: due() plus the score `now`, whether the fix `held`, the `streak` of retests in a row
    it held, the `days` since, and the ladder `rung` to go on with. None when there is nothing to compare: no
    earlier fault, or a setup fault filmed with another club (posture changes with the club)."""
    d = due(rows)
    if not d:
        return None
    r = rows[-1]
    if d["family"] in SETUP_FAMILIES and (club or "driver") != (r.get("club") or "driver"):
        return None
    held = urgency <= 3 or d["start"] - urgency >= HELD_DROP
    old = r.get("retest") or {}
    before = old.get("streak", 0) if old.get("metric") == d["metric"] else 0
    rung = r.get("start_rung") or 2
    return {
        **d,
        "now": urgency,
        "held": held,
        "streak": before + 1 if held else 0,
        "days": days_between(r["session"], session),
        "rung": min(4, rung + 1) if held else rung,
    }


def _line(first: int, now: int, best: int, drills: list[str]) -> str:
    """What happened, in words. It says "while", because a drop is not proof that the drill caused it."""
    if now >= first and best <= first - 2:
        return f"Got to {best}, now back at {now}."
    if now > first:
        return f"Up from {first} to {now}."
    if now == first:
        return f"Still at {now}."
    return f"Dropped {first} → {now}" + (f" while you practiced {drills[-1]}." if drills else ".")


def trends(swings: list[dict], rows: list[dict]) -> list[dict]:
    """One entry per fault the golfer has worked on, the latest first: every score since the work started.

    swings: [{session, urgency: {metric: score}}], oldest first, one per analyzed session."""
    order = []
    for r in reversed(rows):
        if r["focus"] and r["focus"]["metric"] not in order:
            order.append(r["focus"]["metric"])
    out = []
    for metric in order:
        mine = [r for r in rows if r["focus"] and r["focus"]["metric"] == metric]
        begin = natural(mine[0]["session"])
        filmed = {s["session"] for s in swings}
        points = [
            {"session": s["session"], "kind": "swing", "urgency": s["urgency"][metric]}
            for s in swings
            if metric in s["urgency"] and natural(s["session"]) >= begin
        ]
        if (
            mine[0]["session"] not in filmed
        ):  # built from earlier swings: start with the score it was built on
            points.append(
                {
                    "session": mine[0]["session"],
                    "kind": "swing",
                    "urgency": mine[0]["focus"]["urgency"],
                }
            )
        points += [
            {"session": r["session"], "kind": "check", "urgency": r["check"]["urgency"]}
            for r in mine
            if r.get("check")
        ]
        points.sort(key=lambda p: (natural(p["session"]), p["kind"] == "check"))
        drills = list(dict.fromkeys(d for r in mine for d in r["drills"]))
        tests = [r["retest"] for r in rows if (r.get("retest") or {}).get("metric") == metric]
        first, now = points[0]["urgency"], points[-1]["urgency"]
        out.append(
            {
                "metric": metric,
                "label": mine[-1]["focus"]["label"],
                "family": mine[-1]["focus"]["family"],
                "points": points,
                "first": first,
                "now": now,
                "drills": drills,
                "streak": tests[-1]["streak"] if tests else 0,
                "line": _line(first, now, min(p["urgency"] for p in points), drills),
            }
        )
    return out
