"""Videos in, analysis started: shared by range sessions (routes/range.py) and by adding swings on their own.

Adding swings: POST /api/swings (clips) -> GET /api/sessions/{name}/status until it is finished
-> the Analysis tab. No bucket and no plan, but they count toward Progress like range swings.
"""

import datetime
import os
import re
import subprocess
import sys
from typing import List

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from swing.video import VIDEO_EXT

from .common import JOBS, ROOT, SESSIONS, is_demo, natural, read_json, rescore, safe, sdir, valid_club

router = APIRouter()
MAX_CLIPS = 3  # swings added at once; the score is their median


def new_session_name() -> str:
    """Today's next free session name, with its folder made. Every session made in the app is
    <date>_range<n>, range session or not: "latest" is decided by sorting the names, so they must all count
    up in the order they were made."""
    base = f"{datetime.date.today().isoformat()}_range"
    os.makedirs(SESSIONS, exist_ok=True)
    # one past the highest number used today: filling a gap would make a new session sort as an old one
    ends = [n[len(base) :] for n in os.listdir(SESSIONS) if n.startswith(base)]
    k = max([int(e or 1) for e in ends if e == "" or e.isdigit()], default=0) + 1
    while True:
        n = base if k == 1 else f"{base}{k}"
        try:
            os.makedirs(os.path.join(SESSIONS, n))  # takes the name, so two requests can't get the same one
            return n
        except FileExistsError:
            k += 1


def clip_names(names: list[str | None]) -> list[str]:
    """A file name for each upload. Results are stored by name without its ending, and phones send several
    videos with the same one ("trim.mov"), so a repeat gets a number."""
    out, taken = [], set()
    for name in names:
        stem, ext = os.path.splitext(os.path.basename(name or "clip.mov"))
        new, k = stem, 2
        while new.lower() in taken:
            new, k = f"{stem}_{k}", k + 1
        taken.add(new.lower())
        out.append(new + ext)
    return out


def check_videos(clips: list[UploadFile]) -> None:
    """Refuse a file the engine can't read, before a session is made for it."""
    for f in clips:
        if not (f.filename or "").lower().endswith(VIDEO_EXT):
            raise HTTPException(400, "This file type can't be read. Use an .mp4 or .mov video.")


async def save_clips(name: str, clips: list[UploadFile]) -> None:
    """Write the uploaded videos into the session's clips folder."""
    d = os.path.join(sdir(name), "clips")
    os.makedirs(d, exist_ok=True)
    for f, fn in zip(clips, clip_names([f.filename for f in clips])):
        with open(os.path.join(d, fn), "wb") as out:
            while chunk := await f.read(1 << 20):
                out.write(chunk)


def start_analysis(name: str, club: str = "driver") -> None:
    """Run analyze.py on a session's clips in the background, in fast mode (impact by sound). club: what the
    swings were hit with; it stays with them when they are used again."""
    d = sdir(name)
    log = open(os.path.join(d, "run.log"), "w")
    JOBS[name] = subprocess.Popen(
        [
            sys.executable,
            "analyze.py",
            d,
            "--no-clap",
            "--no-framing",
            "--fast",
            "--club",
            club,
            "--model",
            os.path.join(ROOT, "pose_landmarker_heavy.task"),
        ],
        cwd=ROOT,
        stdout=log,
        stderr=subprocess.STDOUT,
    )


def status(name: str) -> dict:
    """Progress of a session's analyze.py job. skipped: how many swings
    couldn't be read, once it is finished, and why."""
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
    doc = None if running else read_json(os.path.join(d, "session.json"))
    failed = not running and (doc is None if job is None else job.poll() != 0)
    error = None
    if failed and job is None:
        error = "The analysis was stopped before it finished. Add your swings again."
    elif failed:
        error = next((l for l in reversed(lines) if l.strip()), "Analysis stopped unexpectedly")
    bad = [w["error"] for w in (doc or {}).get("swings", []) if w.get("error")]
    return {
        "running": running,
        "finished": doc is not None and not failed,
        "failed": failed,
        "error": error,
        "done": int(m[-1][0]) if m else 0,
        "total": int(m[-1][1]) if m else 0,
        "skipped": len(bad),
        "why": "; ".join(sorted(set(bad))) or None,
    }


@router.get("/api/swings")
def swings_list() -> dict:
    """Every analyzed swing, newest first, for the Analysis tab and for a range session that reuses
    earlier ones."""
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
                    "demo": is_demo(n),
                }
            )
    out = [x for x in out if not x["reused"]]  # don't list copies made by earlier reuse
    out.sort(key=lambda x: (natural(x["session"]), natural(x["clip"])), reverse=True)
    return {"swings": out}


@router.post("/api/swings")
async def add_swings(
    clips: List[UploadFile] = File(...), demo: bool = Form(False), club: str = Form("driver")
) -> dict:
    """Analyze 1-3 swings without a range session. club: what they were hit with (range.CLUBS). demo: one of
    the app's demo swings, not the golfer's own (analyze.py marks its history row, see common.load_history)."""
    if len(clips) > MAX_CLIPS:
        raise HTTPException(400, f"Add up to {MAX_CLIPS} videos at a time")
    valid_club(club)
    check_videos(clips)
    name = new_session_name()
    await save_clips(name, clips)
    if demo:
        open(os.path.join(sdir(name), "demo"), "w").close()
    start_analysis(name, club)
    return {"name": name}


@router.get("/api/sessions/{name}/status")
def add_status(name: str) -> dict:
    """How far the analysis of added swings is."""
    if not os.path.isdir(sdir(name)):
        raise HTTPException(404, "Swing not found")
    return status(name)
