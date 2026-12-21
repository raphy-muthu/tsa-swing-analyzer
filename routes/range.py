"""Range sessions: 1-2 swings + a bucket of balls -> a coached session (logic in swing/range.py).

Flow: POST /api/range (film) or /api/range/from-swings or /api/range/practice (reuse swings)
-> GET /api/range/{name} until the plan is built -> progress per block -> check swing -> finish.
"""

import datetime
import json
import os
import re
import subprocess
import sys
from typing import List

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from swing import range as RG

from .common import (
    CT,
    JOBS,
    METRICS,
    ROOT,
    SESSIONS,
    P,
    latest_session,
    load_ranges,
    load_state,
    natural,
    now,
    planner,
    ranges_for,
    read_json,
    rescore,
    safe,
    save_state,
    scoring,
    sdir,
    shift_arg,
    style,
    with_media,
)

router = APIRouter()
RANGE_CHECK_JOBS = {}  # session name -> running checkin.py process for its check swing


def status(name: str):
    """Progress of the analyze.py job for a range session (read by GET /api/range/{name})."""
    n = safe(name)
    d = sdir(n)
    text = (
        open(os.path.join(d, "run.log"), errors="replace").read()
        if os.path.exists(os.path.join(d, "run.log"))
        else ""
    )
    lines = [
        l
        for l in text.splitlines()
        if not re.match(r"^(W0000|I0000|INFO:|WARNING)", l) and "feedback" not in l
    ]
    m = re.findall(r"^\[(\d+)/(\d+)\]", "\n".join(lines), re.M)
    job = JOBS.get(n)
    running = job is not None and job.poll() is None
    failed = job is not None and job.poll() not in (None, 0)
    done = os.path.exists(os.path.join(d, "session.json")) and not running
    error = None
    if failed:
        error = next((l for l in reversed(lines) if l.strip()), "Analysis stopped unexpectedly")
    return {
        "running": running,
        "finished": done and not failed,
        "failed": failed,
        "error": error,
        "done": int(m[-1][0]) if m else 0,
        "total": int(m[-1][1]) if m else 0,
    }


def valid_bucket(bucket):
    """small / medium / large, or any ball count from 10 to 200."""
    try:
        RG.balls_in(bucket)
    except (ValueError, TypeError):
        raise HTTPException(400, "A bucket is small, medium, large or 10 to 200 balls") from None
    return bucket if bucket in RG.BUCKETS else int(bucket)


def range_state(name):
    """The saved range.json of a session (plan, progress, check), or None."""
    return read_json(os.path.join(sdir(name), "range.json"), None)


def save_range(name, st):
    """Write a session's range.json."""
    json.dump(st, open(os.path.join(sdir(name), "range.json"), "w"), indent=2)


def range_plan(name):
    """Build the plan once the swings are analyzed (focus from the median + each swing)."""
    st = range_state(name)
    if st is None:
        raise HTTPException(404)
    if st.get("plan") is None:
        sess = rescore(read_json(os.path.join(sdir(name), "session.json")))
        if sess is None:
            return st
        swings = [
            rescore(read_json(os.path.join(sdir(name), "results", w["clip"] + ".json")))
            for w in sess["swings"]
            if not w.get("error")
        ]
        if st.get("chosen"):  # "Practice this" from the library
            focus, reason, warning = RG.focus_for(
                sess["score"], st["chosen"]["family"], st["chosen"].get("metric")
            )
        else:
            focus, reason, warning = RG.choose_focus(sess["score"], [w["score"] for w in swings])
        pst = load_state()
        rung = pst.get("range_ladders", {}).get(focus["family"]) if focus else None
        plan = RG.build(focus, st["bucket"], rung)
        if focus:
            fm = next((m for m in sess["score"]["metrics"] if m["key"] == focus["metric"]), None)
            plan["focus"]["headline"] = planner.headline(fm) if fm else None
            plan["focus"]["hint"] = P.DIRECTION_HINTS.get((focus["metric"], focus["side"]))
            plan["focus"]["why"] = P.FAMILIES[focus["family"]]["why"]
            plan["focus"]["family_label"] = P.FAMILIES[focus["family"]]["label"]
            plan["focus"]["tpi"] = P.FAMILIES[focus["family"]]["tpi"]
            plan["focus"]["warning"] = warning
            plan["focus"]["cost"] = CT.COSTS.get((focus["metric"], focus["side"]))
            plan["focus"]["pro_line"] = CT.PRO_LINE.get(focus["metric"])
            plan["focus"]["short"] = focus["label"]
            plan["focus"].update(
                {
                    "coach": CT.SHORT.get((focus["metric"], focus["side"])),
                    "goal_short": CT.GOAL.get((focus["metric"], focus["side"])),
                    "causes": CT.CAUSES.get((focus["metric"], focus["side"]), []),
                    "check_lines": CT.CHECK_LINES.get(focus["metric"], CT.SETUP_LINES),
                }
            )
            plan["focus"]["hold"] = P.ladder(focus["family"], focus["metric"], focus["side"])[1][
                0
            ]  # the step-back drill
        plan["reason"] = reason
        st.update(
            {
                "plan": plan,
                "progress": [{"hits": 0, "misses": 0, "done": False} for _ in plan["blocks"]],
                "swing_count": len(swings),
                "overall": sess["score"]["overall"],
            }
        )
        save_range(name, st)
    return st


@router.post("/api/range")
async def range_create(clips: List[UploadFile] = File(...), bucket: str = Form("medium")):
    """Start a range session from 1-2 filmed swings: save the clips and start analyze.py in
    fast (range) mode. The app then polls GET /api/range/{name} until the plan is ready."""
    bucket = valid_bucket(bucket)
    base = f"{datetime.date.today().isoformat()}_range"
    n, k = base, 2
    while os.path.exists(os.path.join(SESSIONS, n)):
        n, k = f"{base}{k}", k + 1
    d = sdir(n)
    os.makedirs(os.path.join(d, "clips"), exist_ok=True)
    for f in clips[:2]:
        with open(os.path.join(d, "clips", os.path.basename(f.filename or "clip.mov")), "wb") as out:
            while chunk := await f.read(1 << 20):
                out.write(chunk)
    save_range(n, {"bucket": bucket, "created": now(), "plan": None})
    log = open(os.path.join(d, "run.log"), "w")
    JOBS[n] = subprocess.Popen(
        [
            sys.executable,
            "analyze.py",
            d,
            "--no-clap",
            "--no-framing",
            "--fast",
            "--model",
            os.path.join(ROOT, "pose_landmarker_heavy.task"),
        ],
        cwd=ROOT,
        stdout=log,
        stderr=subprocess.STDOUT,
    )
    return {"name": n}


@router.get("/api/swings")
def swings_list():
    """Every analyzed swing, newest first, so a range session can reuse earlier swings."""
    out = []
    for n in os.listdir(SESSIONS):
        d = os.path.join(SESSIONS, n, "results")
        if not os.path.isdir(d):
            continue
        for f in os.listdir(d):
            if not f.endswith(".json"):
                continue
            r = rescore(read_json(os.path.join(d, f)))
            if not r or "score" not in r:
                continue
            ff = r["score"]["fix_first"]
            out.append(
                {
                    "session": n,
                    "clip": f[:-5],
                    "swing_no": r.get("swing_no"),
                    "overall": r["score"]["overall"],
                    "fix_first": ff["label"] if ff else None,
                    "image": (r.get("images") or {}).get("setup"),
                    "reused": bool(r.get("reused_from")),
                }
            )
    out = [x for x in out if not x["reused"]]  # don't list copies made by earlier reuse
    out.sort(key=lambda x: (natural(x["session"]), natural(x["clip"])), reverse=True)
    return {"swings": out}


@router.post("/api/range/from-swings")
def range_from_swings(item: dict):
    """item: {swings: [{session, clip}] (1-2), bucket}. Builds a range session from swings that
    were already analyzed: no filming, no waiting. Doesn't add a new entry to Progress, since
    these swings are already counted there."""
    bucket = item.get("bucket", "medium")
    picks = (item.get("swings") or [])[:2]
    bucket = valid_bucket(bucket)
    if not picks:
        raise HTTPException(400, "Pick 1 or 2 swings")
    return reuse_swings(picks, bucket)


@router.post("/api/range/practice")
def range_practice(item: dict):
    """item: {family, metric?, bucket}. "Practice this" from the drill library: a range session
    built around the fault the user picked, measured against their latest session's swings."""
    family, bucket = item.get("family"), item.get("bucket", "medium")
    if family not in P.FAMILIES:
        raise HTTPException(400, "Unknown fault")
    bucket = valid_bucket(bucket)
    latest = latest_session()
    if latest is None:
        raise HTTPException(400, "Analyze a swing first, so the app has something to measure against.")
    picks = [{"session": latest["name"], "clip": w["clip"]} for w in latest["swings"] if not w.get("error")]
    if not picks:
        raise HTTPException(400, "Your latest session has no usable swings.")
    return reuse_swings(picks, bucket, {"chosen": {"family": family, "metric": item.get("metric")}})


def reuse_swings(picks, bucket, extra=None):
    """Make a new range session from swings that were already analyzed: copy their results and
    photos, score the median of them, and leave the plan to be built on first read."""
    import numpy as np

    docs = []
    for pk in picks:
        r = read_json(os.path.join(sdir(pk["session"]), "results", os.path.basename(pk["clip"]) + ".json"))
        if r is None:
            raise HTTPException(404, f"Swing not found: {pk['session']} / {pk['clip']}")
        docs.append((pk, r))
    base = f"{datetime.date.today().isoformat()}_range"
    n, k = base, 2
    while os.path.exists(os.path.join(SESSIONS, n)):
        n, k = f"{base}{k}", k + 1
    d = sdir(n)
    for sub in ("results", "images"):
        os.makedirs(os.path.join(d, sub), exist_ok=True)
    swings = []
    for i, (pk, r) in enumerate(docs, 1):
        clip = f"{pk['session']}__{pk['clip']}"
        r = dict(r)
        r["swing_no"] = i
        r["clip_base"] = clip
        r["reused_from"] = pk
        imgs = {}
        for ph, fn in (r.get("images") or {}).items():
            src = os.path.join(sdir(pk["session"]), "images", fn)
            if os.path.exists(src):
                dst = f"{clip}_{ph}.jpg"
                imgs[ph] = dst
                open(os.path.join(d, "images", dst), "wb").write(open(src, "rb").read())
        r["images"] = imgs
        json.dump(r, open(os.path.join(d, "results", clip + ".json"), "w"), indent=2)
        swings.append({"swing_no": i, "clip": clip, "overall": r["score"]["overall"]})
    keys = sorted({key for _, r in docs for key in r["metrics"]})  # club metrics can be missing on a swing
    med = {key: float(np.median([r["metrics"][key] for _, r in docs if key in r["metrics"]])) for key in keys}
    match = docs[0][1].get("match")  # who the first picked swing swings like
    sc = scoring.score(med, style.shifted(load_ranges(), match))
    rep_doc = json.load(open(os.path.join(d, "results", swings[0]["clip"] + ".json")))
    json.dump(
        {
            "name": n,
            "analyzed": now(),
            "swing_count": len(docs),
            "score": sc,
            "swings": swings,
            "images": rep_doc.get("images"),
            "keypoints": rep_doc.get("keypoints"),
            "joints": rep_doc.get("joints"),
            "crops": rep_doc.get("crops"),
            "plane": rep_doc.get("plane"),
            "reused": True,
            "match": match,
        },
        open(os.path.join(d, "session.json"), "w"),
        indent=2,
    )
    save_range(n, {"bucket": bucket, "created": now(), "plan": None, "reused": picks, **(extra or {})})
    return {"name": n}


@router.get("/api/range")
def range_current():
    """The most recent range session (the app resumes it if it isn't finished)."""
    names = sorted(
        [
            n
            for n in os.listdir(SESSIONS)
            if "_range" in n and os.path.exists(os.path.join(SESSIONS, n, "range.json"))
        ],
        key=natural,
    )
    return {
        "current": names[-1] if names else None,
        "finished": bool(names) and bool((range_state(names[-1]) or {}).get("finished")),
    }


@router.get("/api/range/{name}")
def range_get(name: str):
    """A range session: still analyzing (with progress), or the plan with drill media, progress
    per block, the summary so far and which drills have been seen."""
    st = range_plan(name)
    if st.get("plan") is None:
        return {"name": safe(name), "analyzing": True, **status(name)}
    if st.get("plan"):
        st = json.loads(json.dumps(st))
        for b in st["plan"]["blocks"]:
            b["steps"] = [with_media(d) if d.get("id") else d for d in b["steps"]]
            for d in b["steps"]:  # plans saved before the Daylight copy
                if d.get("id") and "short_steps" not in d and d["id"] in CT.SHORT_STEPS:
                    d["short_steps"] = CT.SHORT_STEPS[d["id"]]
            if b["kind"] == "check":
                b["title"] = "Swing check"
        f = st["plan"].get("focus")
        if f and "coach" not in f:
            f.update(
                {
                    "coach": CT.SHORT.get((f["metric"], f["side"])),
                    "goal_short": CT.GOAL.get((f["metric"], f["side"])),
                    "causes": CT.CAUSES.get((f["metric"], f["side"]), []),
                    "check_lines": CT.CHECK_LINES.get(f["metric"], CT.SETUP_LINES),
                }
            )
        if (st["plan"].get("focus") or {}).get("hold"):
            st["plan"]["focus"]["hold"] = with_media(st["plan"]["focus"]["hold"])
    return {
        "name": safe(name),
        "analyzing": False,
        **st,
        "summary": RG.summarize(st["plan"], st["progress"], st.get("check")),
        "seen_drills": load_state().get("seen_drills", []),
    }


@router.post("/api/range/{name}/progress")
def range_progress(name: str, item: dict):
    """item: {block: i, start?: true, hits?: n, misses?: n, done?: bool, feel?: 1-10}"""
    st = range_plan(name)
    try:
        i = int(item.get("block", -1))
    except (TypeError, ValueError):
        raise HTTPException(400, "Unknown block") from None
    if not st.get("plan") or not 0 <= i < len(st["progress"]):
        raise HTTPException(400, "Unknown block")
    if item.get("start") and not st.get("started"):  # first block opened: the session's real start time
        st["started"] = now()
    for k in ("hits", "misses"):
        if k in item:
            st["progress"][i][k] = max(0, int(item[k]))
    if "done" in item:
        st["progress"][i]["done"] = bool(item["done"])
    if "feel" in item:  # optional "How did that feel?" answer
        f = item["feel"]
        if isinstance(f, (int, float)) and not isinstance(f, bool) and 1 <= f <= 10:
            f = int(round(f))
        elif f not in (None, "Rarely", "About half", "Mostly"):
            raise HTTPException(400, "feel must be 1 to 10")
        st["progress"][i]["feel"] = f
    save_range(name, st)
    return {**st, "summary": RG.summarize(st["plan"], st["progress"], st.get("check"))}


@router.post("/api/range/{name}/check")
async def range_check(name: str, clip: UploadFile = File(...)):
    """Start scoring the check swing: save the clip and run checkin.py on the focus metric."""
    st = range_plan(name)
    focus = (st.get("plan") or {}).get("focus")
    if not focus:
        raise HTTPException(400, "This session has no focus to check")
    d = os.path.join(sdir(name), "check")
    os.makedirs(d, exist_ok=True)
    path = os.path.join(d, os.path.basename(clip.filename or "check.mov"))
    with open(path, "wb") as out:
        while chunk := await clip.read(1 << 20):
            out.write(chunk)
    for f in ("result.json", "applied.json"):
        if os.path.exists(os.path.join(d, f)):
            os.replace(os.path.join(d, f), os.path.join(d, f + ".old"))
    log = open(os.path.join(d, "run.log"), "w")
    RANGE_CHECK_JOBS[safe(name)] = subprocess.Popen(
        [
            sys.executable,
            "checkin.py",
            d,
            focus["metric"],
            path,
            "--model",
            os.path.join(ROOT, "pose_landmarker_heavy.task"),
            *shift_arg(read_json(os.path.join(sdir(name), "session.json")), focus["metric"]),
        ],
        cwd=ROOT,
        stdout=log,
        stderr=subprocess.STDOUT,
    )
    return {"started": True}


@router.get("/api/range/{name}/check")
def range_check_status(name: str):
    """The check swing result. The first time it is read, the plan adapts: pass -> new targets
    and holes, not yet -> more drill and feel work (swing/range.py adapt)."""
    d = os.path.join(sdir(name), "check")
    job = RANGE_CHECK_JOBS.get(safe(name))
    res = read_json(os.path.join(d, "result.json"))
    if res is None:
        failed = job is not None and job.poll() not in (None, 0)
        return {"running": job is not None and job.poll() is None, "failed": failed}
    st = range_plan(name)
    if not os.path.exists(os.path.join(d, "applied.json")):  # apply each check result once
        n_before = len(st["plan"]["blocks"])
        st["check"] = {
            **RG.adapt(st["plan"], res["urgency"]),
            "value": res["value"],
            "at": now(),
            "visual": res.get("visual"),
        }
        nb = len(st["plan"]["blocks"])  # Not yet can change the number of blocks
        if nb != n_before:
            st["progress"] = st["progress"][:nb] + [
                {"hits": 0, "misses": 0, "done": False} for _ in range(nb - len(st["progress"][:nb]))
            ]
        save_range(name, st)
        json.dump({"ok": True}, open(os.path.join(d, "applied.json"), "w"))
    return {
        "running": False,
        "finished": True,
        "check": st["check"],
        "plan": st["plan"],
        "ranges": ranges_for(read_json(os.path.join(sdir(name), "session.json")))[res["metric"]],
        "label": METRICS[res["metric"]][0],
    }


@router.post("/api/range/{name}/finish")
def range_finish(name: str):
    """Finish the session: record where this fault's ladder starts next time and return the summary."""
    st = range_plan(name)
    plan = st.get("plan") or {}
    focus = plan.get("focus")
    if focus and not st.get("finished"):
        pst = load_state()
        lad = pst.setdefault("range_ladders", {})
        start = plan.get("start_rung", P.start_rung(focus["urgency"]))
        passed = (st.get("check") or {}).get("passed")
        lad[focus["family"]] = min(4, start + 1) if passed else start
        save_state(pst)
    st["finished"] = now()
    save_range(name, st)
    return {**st, "summary": RG.summarize(plan, st.get("progress") or [], st.get("check"))}
