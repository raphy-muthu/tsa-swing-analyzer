"""Shared state and helpers for the API routes.

Paths, safe session names, JSON reading, re-scoring saved results with the current rules, and
the practice state file. Every route module imports from here; nothing here defines a route.
"""

import datetime
import json
import os
import re
from typing import Any

from fastapi import HTTPException

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SESSIONS = os.environ.get("SWING_SESSIONS") or os.path.join(
    ROOT, "sessions"
)  # tests point this at a temp folder
os.makedirs(SESSIONS, exist_ok=True)

from swing import (  # noqa: E402
    club,  # noqa: E402
    confidence,
    scoring,
    style,
)
from swing import content as CT  # noqa: E402
from swing import diagrams as DG  # noqa: E402
from swing import plan as planner  # noqa: E402
from swing import practice as P  # noqa: E402
from swing import range as RG  # noqa: E402
from swing.progress import DAY, natural  # noqa: E402
from swing.scoring import METRICS, load_ranges  # noqa: E402,F401  (METRICS re-exported for the routes)

API_VERSION = 22  # bump when the API's response shapes change; must match web/src/App.jsx
JOBS = {}  # session name -> running analyze.py process
PRACTICE = os.path.join(SESSIONS, "practice.json")
MEDIA = os.path.join(ROOT, "media")  # drill demo images/videos: media/<drill id>.<ext>
MEDIA_EXT = (".mp4", ".mov", ".webm", ".jpg", ".jpeg", ".png", ".webp", ".gif")


def ranges_for(doc: dict | None) -> dict[str, dict]:
    """Tour ranges, re-centred on the pros who swing like this golfer when the swing has a 3D match (swing/style.py)."""
    return style.shifted(load_ranges(), (doc or {}).get("match"))


def shift_arg(doc: dict | None, metric: str) -> list[str]:
    """checkin.py flag that judges a check swing against the same matched-pro range as its session."""
    return ["--shift", str(((doc or {}).get("match") or {}).get("shift", {}).get(metric, 0.0))]


def rescore(doc: dict | None) -> dict | None:
    """Re-score a saved session/swing with the current scoring rules (values are stored, so this
    is instant). Keeps every screen consistent after ranking changes without re-analyzing video."""
    if not doc or "score" not in doc:
        return doc
    values = {m["key"]: m["value"] for m in doc["score"]["metrics"]}
    if (doc.get("swing_count") or 1) == 1:  # a session's median of 2 swings has no single photo to check
        values = club.trusted(values, doc.get("plane"))
    sc = scoring.score(values, ranges_for(doc))
    doc["score"] = sc
    for m in sc["metrics"] + ([sc["fix_first"]] if sc.get("fix_first") else []):
        add_coach(m)
    doc["plan"] = planner.build_plan(sc)
    doc["headline"] = planner.headline(sc["fix_first"]) if sc["fix_first"] else None
    return doc


def session_confidence(name: str, doc: dict) -> dict | None:
    """The high / medium / low label for a session, from its saved swings (swing/confidence.py)."""
    clips = [w["clip"] for w in doc.get("swings") or [] if not w.get("error")]
    swings = {c: read_json(os.path.join(sdir(name), "results", os.path.basename(c) + ".json")) for c in clips}
    found = [r for r in swings.values() if r]
    if not found:
        return None
    return confidence.of_session(swings.get(doc.get("representative")) or found[0], found)


def score_history(h: dict) -> dict:
    """Score one row of history.json with today's rules (the same as rescore() gives its session)."""
    values = h["median"]
    if h.get("swings", 1) == 1:
        doc = read_json(os.path.join(sdir(h["session"]), "session.json")) or {}
        values = club.trusted(values, doc.get("plane"))
    return scoring.score(values, ranges_for(h))


def add_coach(m: dict) -> dict:
    """Short coach copy on a scored metric: side (-1/0/1), short phrase, goal, causes, cost, why."""
    side = P.side_of(m) if m.get("urgency", 0) > 3 else 0
    m.update({"side": side, **CT.coach(m["key"], side)})
    return m


def safe(name: str | None) -> str:
    """A session name made safe for a folder name (letters, digits, _ and -), max 60 characters."""
    s = re.sub(r"[^A-Za-z0-9_-]+", "_", (name or "").strip())[:60]
    return s or datetime.date.today().isoformat()


def sdir(name: str) -> str:
    """Folder of a session. Refuses names that would escape the sessions folder."""
    d = os.path.join(SESSIONS, safe(name))
    if not os.path.realpath(d).startswith(os.path.realpath(SESSIONS)):
        raise HTTPException(404)
    return d


def read_json(path: str, default: Any = None) -> Any:
    """Parsed JSON file, or `default` if it's missing or broken."""
    try:
        return json.load(open(path))
    except (OSError, ValueError):
        return default


def now() -> str:
    """Current local time, to the minute, as an ISO string."""
    return datetime.datetime.now().isoformat(timespec="minutes")


def load_state() -> dict:
    """The saved practice state: {"seen_drills": [...], "range_ladders": {family: rung}}."""
    return read_json(PRACTICE, {})


def save_state(st: dict) -> None:
    """Write the practice state back to sessions/practice.json."""
    json.dump(st, open(PRACTICE, "w"), indent=2)


def load_history() -> list[dict]:
    """The golfer's sessions, oldest first (history.json). Demo swings count only until the golfer adds a
    swing of their own: after that, someone else's scores would spoil their progress."""
    hist = read_json(os.path.join(SESSIONS, "history.json"), [])
    return [h for h in hist if not h.get("demo")] or hist


def is_demo(name: str) -> bool:
    """Is this session one of the app's demo swings, or practice built on one?"""
    return os.path.exists(os.path.join(sdir(name), "demo"))


def valid_club(club: str) -> str:
    """The club, if the app knows it."""
    if club not in RG.CLUBS:
        raise HTTPException(400, "Club must be driver, wood, iron or wedge")
    return club


def range_rows(before: str | None = None) -> list[dict]:
    """The golfer's practiced range sessions, oldest first, as swing/progress.py reads them. A session counts
    once a block is done. before: only sessions older than this one. Demo swings never count."""
    out = []
    for n in sorted((x for x in os.listdir(SESSIONS) if DAY.match(x) and "_range" in x), key=natural):
        if before and natural(n) >= natural(before):
            break
        st = read_json(os.path.join(SESSIONS, n, "range.json"))
        if not st or not st.get("plan") or is_demo(n) or not any(p["done"] for p in st["progress"]):
            continue
        plan, check = st["plan"], st.get("check")
        out.append(
            {
                "session": n,
                "focus": plan.get("focus"),
                "start_rung": plan.get("start_rung"),
                "club": st.get("club"),
                "drills": [
                    b["steps"][0]["name"]
                    for b, p in zip(plan["blocks"], st["progress"])
                    if p["done"] and b["kind"] in ("hold", "drill", "feel") and b["steps"]
                ],
                "check": {k: check.get(k) for k in ("urgency", "value", "passed")} if check else None,
                "retest": st.get("retest"),
            }
        )
    return out


def add_checks(doc: dict | None) -> dict | None:
    """Put the swing checks filmed since this session into its scores, so the app doesn't ask for a fix the
    golfer has just made. Only the measurement that was checked changes. doc["checked"]: the newest one."""
    if not doc:
        return doc
    done = [r for r in range_rows() if r["check"] and natural(r["session"]) >= natural(doc["name"])]
    if not done:
        return doc
    values = {r["focus"]["metric"]: r["check"]["value"] for r in done}
    for m in doc["score"]["metrics"]:
        m["value"] = values.get(m["key"], m["value"])
    r = done[-1]
    f = r["focus"]
    doc["checked"] = {
        "session": r["session"],
        "metric": f["metric"],
        "label": f["label"],
        "start": f["urgency"],
        "now": r["check"]["urgency"],
        "passed": r["check"]["passed"],
    }
    return rescore(doc)


def latest_session() -> dict | None:
    """The most recently analyzed session, scored with the swing checks since, or None before the first one."""
    hist = load_history()
    if not hist:
        return None
    return add_checks(rescore(read_json(os.path.join(sdir(hist[-1]["session"]), "session.json"))))


def find_3d(name: str, s: dict | None = None) -> str | None:
    """Path of the 3D stick figure for a session's most typical swing (analyze.py, swing/world.py), or None."""
    s = s or read_json(os.path.join(sdir(name), "session.json")) or {}
    res = os.path.join(sdir(name), "results")
    for c in [s.get("representative")] + [w.get("clip") for w in s.get("swings", [])]:
        p = os.path.join(res, f"{os.path.basename(c)}_3d.json") if c else None
        if p and os.path.exists(p):
            return p
    return None


def with_media(d: dict) -> dict:
    """A copy of the drill with its demo file and right/wrong diagrams attached."""
    d = dict(d)
    dg = DG.diagram_info(d["id"])
    if dg and os.path.exists(os.path.join(ROOT, "web", "dist", dg["right"])):
        d["diagram"] = {**dg, "right": "/" + dg["right"], "wrong": "/" + dg["wrong"] if dg["wrong"] else None}
    for ext in MEDIA_EXT:
        if os.path.exists(os.path.join(MEDIA, d["id"] + ext)):
            d["media"] = {
                "url": f"/media/{d['id']}{ext}",
                "kind": "video" if ext in (".mp4", ".mov", ".webm") else "image",
            }
            break
    return d
