"""The Drills tab: the drill library by fault family, one drill, "seen" tracking, demo media."""

import os

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from .common import (
    CT,
    MEDIA,
    MEDIA_EXT,
    METRICS,
    P,
    find_3d,
    latest_session,
    load_state,
    planner,
    save_state,
    with_media,
)

router = APIRouter()


def rungs_json(lad: dict[int, list[dict]]) -> list[dict]:
    """A ladder ({rung: [drills]}) as a list the app can show in order, with media attached."""
    return [{"rung": r, "name": P.RUNGS[r], "drills": [with_media(d) for d in lad[r]]} for r in sorted(lad)]


@router.get("/api/drills")
def drills() -> dict:
    """The whole drill library: every fault family, its ladder (Hold -> Slow -> 70% -> Full) for
    the direction you're off (where the drills differ by direction), the other direction's drills,
    your latest scores, the level to start on, and which drills you've already seen."""
    latest = latest_session()
    by = {m["key"]: m for m in latest["score"]["metrics"]} if latest else {}
    out = []
    for key, f in P.FAMILIES.items():
        ms = []
        for mk in f["metrics"]:
            m = by.get(mk)
            side = P.side_of(m) if m and m["urgency"] > 3 else 0
            ms.append(
                {
                    "key": mk,
                    "label": METRICS[mk][0],
                    "urgency": m["urgency"] if m else None,
                    "side": side,
                    **CT.coach(mk, side),
                    "rank_urgency": m.get("rank_urgency") if m else None,
                    "issue": m["issue"] if m else None,
                    "hint": P.DIRECTION_HINTS.get((mk, side)) if side else None,
                    "style_note": m.get("style_note") if m else None,
                    "rungs": rungs_json(P.ladder(key, mk, side)) if (mk, side) in P.VARIANTS else None,
                }
            )
        worst = max([x["rank_urgency"] or 0 for x in ms] or [0])
        top = max(ms, key=lambda x: x["rank_urgency"] or 0) if worst > 3 else None
        # drills for the other directions, so the library shows every drill
        others = {}  # grouped: directions that share the same drills show once
        for (mk, side), v in P.VARIANTS.items():
            if mk in f["metrics"] and not (top and top["key"] == mk and top["side"] == side):
                sig = tuple((r, tuple(d["id"] for d in ds)) for r, ds in sorted(v.items()))
                o = others.setdefault(
                    sig,
                    {
                        "for": [],
                        "rungs": [
                            {"rung": r, "name": P.RUNGS[r], "drills": [with_media(d) for d in ds]}
                            for r, ds in sorted(v.items())
                        ],
                    },
                )
                o["for"].append(
                    {"metric": mk, "side": side, "title": planner.HEADLINES.get((mk, side), METRICS[mk][0])}
                )
        others = list(others.values())
        out.append(
            {
                "key": key,
                "label": f["label"],
                "tpi": f["tpi"],
                "why": f["why"],
                "metrics": ms,
                "worst": worst or None,
                "start_rung": P.start_rung(worst) if worst > 3 else None,
                "rungs": rungs_json(P.ladder(key, top["key"], top["side"]) if top else P.LADDERS[key]),
                "others": others,
            }
        )
    return {
        "families": out,
        "session": latest["name"] if latest else None,
        "has_3d": bool(latest and find_3d(latest["name"], latest)),
        "seen": load_state().get("seen_drills", []),
    }


@router.get("/api/drills/{drill_id}")
def drill_detail(drill_id: str) -> dict:
    """One drill in full, plus the faults and levels it's used for."""
    d = P.all_drills().get(drill_id)
    if d is None:
        raise HTTPException(404, "Unknown drill")
    used = []
    for fam, lad in P.LADDERS.items():
        used += [
            {
                "family": fam,
                "family_label": P.FAMILIES[fam]["label"],
                "rung": r,
                "level": P.RUNGS[r],
                "direction": None,
            }
            for r, ds in lad.items()
            if any(x["id"] == drill_id for x in ds)
        ]
    for (mk, side), v in P.VARIANTS.items():
        used += [
            {
                "family": P.FAMILY_OF[mk],
                "family_label": P.FAMILIES[P.FAMILY_OF[mk]]["label"],
                "rung": r,
                "level": P.RUNGS[r],
                "direction": planner.HEADLINES.get((mk, side)),
            }
            for r, ds in v.items()
            if any(x["id"] == drill_id for x in ds)
        ]
    return {**with_media(d), "used_in": used, "seen": drill_id in load_state().get("seen_drills", [])}


@router.post("/api/drills/{drill_id}/seen")
def drill_seen(drill_id: str) -> dict:
    """Marks a drill as seen: after the first time, the app shows just the cue."""
    if drill_id not in P.all_drills():
        raise HTTPException(404, "Unknown drill")
    st = load_state()
    seen = st.setdefault("seen_drills", [])
    if drill_id not in seen:
        seen.append(drill_id)
        save_state(st)
    return {"seen": seen}


@router.get("/media/{name}")
def media_file(name: str) -> FileResponse:
    """A drill demo photo or video from media/. Only known file types, no other folders."""
    p = os.path.join(MEDIA, os.path.basename(name))
    if not os.path.isfile(p) or os.path.splitext(p)[1].lower() not in MEDIA_EXT:
        raise HTTPException(404)
    return FileResponse(p)
