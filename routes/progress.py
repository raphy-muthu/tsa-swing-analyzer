"""Progress over time, what the next session retests, and the coach's assignment.

A coach's answer arrives in a link (web/src/coachlink.js). The app sends it here only after the golfer
taps "Use this in my next session"; everything in it is checked again, because anyone can write a link.
"""

import re

from fastapi import APIRouter, HTTPException

from swing import progress

from .common import METRICS, P, load_history, load_state, now, range_rows, save_state, score_history

router = APIRouter()
NOTE_MAX = 280


@router.get("/api/progress")
def get_progress() -> dict:
    """faults: the trend of each fault worked on. retest: what the next filmed session measures again.
    coach: an assignment waiting for the next session, or None."""
    rows = range_rows()
    swings = [
        {"session": h["session"], "urgency": {m["key"]: m["urgency"] for m in score_history(h)["metrics"]}}
        for h in load_history()
        if h.get("median") and not h.get("demo")
    ]
    return {
        "faults": progress.trends(swings, rows),
        "retest": progress.due(rows),
        "coach": load_state().get("coach"),
    }


def valid_assignment(a: dict) -> dict:
    """Only the known fields of an assignment, each checked. Raises 400 on anything else."""
    metric, drill, rung, note, date = (a.get(k) for k in ("metric", "drill", "rung", "note", "date"))
    ok = (
        isinstance(metric, str)
        and metric in METRICS
        and type(rung) is int
        and rung in P.RUNGS
        and isinstance(drill, str)
        and drill in P.all_drills()
        and isinstance(note, str)
        and len(note) <= NOTE_MAX
        and isinstance(date, str)
        and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date)
    )
    if not ok:
        raise HTTPException(400, "This coach link can't be used")
    return {"metric": metric, "drill": drill, "rung": rung, "note": note, "date": date}


@router.post("/api/coach")
def set_assignment(item: dict) -> dict:
    """Save a coach's assignment for the next range session. An empty item removes it."""
    st = load_state()
    if item:
        st["coach"] = {**valid_assignment(item), "received": now()}
    else:
        st.pop("coach", None)
    save_state(st)
    return {"coach": st.get("coach")}
