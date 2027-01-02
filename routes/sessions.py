"""Swing analyses: the Progress tab, history, one session, one swing, photos, 3D and pro data."""

import os

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from swing import club3d, confidence, track

from .common import (
    API_VERSION,
    JOBS,
    METRICS,
    ROOT,
    SESSIONS,
    find_3d,
    is_demo,
    latest_session,
    load_history,
    load_ranges,
    natural,
    ranges_for,
    read_json,
    rescore,
    score_history,
    sdir,
    session_confidence,
)

router = APIRouter()
PRO_POSE = read_json(os.path.join(ROOT, "data", "pro_pose.json"), {})


@router.get("/api/overview")
def overview() -> dict:
    """The Progress tab: every past session re-scored with today's rules, the latest session in full, the
    metric list, the API version the app checks, and the analyses still running: range sessions, and
    swings added on their own (adding)."""
    hist = load_history()
    is_range = lambda n: os.path.exists(os.path.join(sdir(n), "range.json"))
    running = [n for n, j in JOBS.items() if j.poll() is None]
    metrics = [{"key": k, "label": v[0], "phase": v[1], "unit": v[2]} for k, v in METRICS.items()]
    for h in hist:  # re-score stored medians with current rules
        if h.get("median"):
            sc = score_history(h)
            h["overall"], h["phases"] = sc["overall"], sc["phases"]
            h["urgency"] = {m["key"]: m["urgency"] for m in sc["metrics"]}
    latest = latest_session()
    if latest:
        latest["has_3d"] = bool(find_3d(latest["name"], latest))
        latest["confidence"] = session_confidence(latest["name"], latest)
    return {
        "api_version": API_VERSION,
        "history": hist,
        "metrics": metrics,
        "running": [n for n in running if is_range(n)],
        "adding": [n for n in running if not is_range(n)],
        "latest": latest,
    }


@router.get("/api/history")
def history() -> dict:
    """Every session for Swing history, newest first: swing analyses (from history.json) and range
    sessions (with their swing check, if any). Range sessions built from reused swings aren't
    in history.json, so they only show up here as range sessions."""
    hist = {h["session"]: h for h in load_history()}
    own = any(not h.get("demo") for h in hist.values())
    out = []
    for n in os.listdir(SESSIONS):
        d = os.path.join(SESSIONS, n)
        if not os.path.isdir(d) or (own and is_demo(n)):  # practice on a demo swing leaves with the demo
            continue
        rg = read_json(os.path.join(d, "range.json"))
        if rg is not None:
            if not rg.get("plan"):
                continue
            chk = rg.get("check") or {}
            out.append(
                {
                    "session": n,
                    "kind": "range",
                    "date": n[:10],
                    "overall": rg.get("overall"),
                    "swings": rg.get("swing_count"),
                    "demo": is_demo(n),
                    "finished": bool(rg.get("finished")),
                    "check": {
                        "start": chk.get("start_urgency"),
                        "now": chk.get("urgency"),
                        "passed": chk.get("passed"),
                    }
                    if chk
                    else None,
                }
            )
        elif n in hist:
            s = read_json(os.path.join(d, "session.json")) or {}
            sc = score_history(hist[n]) if hist[n].get("median") else None
            out.append(
                {
                    "session": n,
                    "kind": "full" if (s.get("swing_count") or hist[n].get("swings", 1)) > 3 else "analysis",
                    "date": n[:10],
                    "overall": sc["overall"] if sc else hist[n].get("overall"),
                    "swings": s.get("swing_count") or hist[n].get("swings"),
                    "demo": bool(hist[n].get("demo")),
                }
            )
    out.sort(key=lambda x: natural(x["session"]), reverse=True)
    return {"sessions": out}


@router.get("/api/ranges")
def ranges() -> dict:
    """The tour ranges every score is measured against."""
    return load_ranges()


@router.get("/api/sessions/{name}")
def session(name: str) -> dict:
    """One analyzed session, re-scored, with its ranges."""
    s = rescore(read_json(os.path.join(sdir(name), "session.json")))
    if s is None:
        raise HTTPException(404, "Session not analyzed yet")
    s["ranges"] = ranges_for(s)
    s["has_3d"] = bool(find_3d(name, s))
    s["confidence"] = session_confidence(name, s)
    return s


@router.get("/api/sessions/{name}/swings/{clip}")
def swing(name: str, clip: str) -> dict:
    """One swing of a session, re-scored, with its ranges."""
    r = rescore(read_json(os.path.join(sdir(name), "results", os.path.basename(clip) + ".json")))
    if r is None:
        raise HTTPException(404)
    r["ranges"] = ranges_for(r)
    r["confidence"] = confidence.of_swing(r)
    r["has_video"] = bool(swing_video(name, clip, r))
    r["has_3d"] = bool(swing_3d_path(name, clip))
    return r


def swing_video(name: str, clip: str, r: dict | None = None) -> str | None:
    """Path of the video a swing was filmed on, or None (reused swings and deleted clips have none)."""
    r = r or read_json(os.path.join(sdir(name), "results", os.path.basename(clip) + ".json")) or {}
    p = os.path.join(sdir(name), "clips", os.path.basename(r.get("clip") or ""))
    return p if os.path.isfile(p) else None


def swing_3d_path(name: str, clip: str) -> str | None:
    """Path of one swing's 3D stick figure (analyze.py, swing/world.py), or None."""
    p = os.path.join(sdir(name), "results", os.path.basename(clip) + "_3d.json")
    return p if os.path.isfile(p) else None


@router.get("/api/sessions/{name}/swings/{clip}/video")
def video(name: str, clip: str) -> FileResponse:
    """The swing's own video, for the replay on the Analysis tab. Answers range requests, so the
    phone can jump around in it. An iPhone .mov holds the same tracks as an .mp4, and some browsers
    only play it when it is called one."""
    p = swing_video(name, clip)
    if not p:
        raise HTTPException(404, "No video saved for this swing")
    webm = p.lower().endswith(".webm")
    return FileResponse(p, media_type="video/webm" if webm else "video/mp4")


@router.get("/api/sessions/{name}/swings/{clip}/lines")
def swing_lines(name: str, clip: str) -> dict:
    """The body in every frame of one swing, drawn over its video (swing/track.py)."""
    d, clip = os.path.join(sdir(name), "results"), os.path.basename(clip)
    r = read_json(os.path.join(d, clip + ".json")) or {}
    p = track.pose_file(d, clip, r)
    doc = track.lines(p, r) if p else None
    if doc is None:
        raise HTTPException(404, "No body lines saved for this swing")
    return doc


@router.get("/api/sessions/{name}/swings/{clip}/3d")
def swing_3d_one(name: str, clip: str) -> dict:
    """The 3D stick figure of one swing."""
    p = swing_3d_path(name, clip)
    if not p:
        raise HTTPException(404, "No 3D for this swing. Analyze it again to make one.")
    return club3d.add_expected(read_json(p))


@router.get("/api/pro-3d/{pid}")
def pro_3d_one(pid: str) -> dict:
    """One pro's swing on the shared clock (tools/reference/build_pro3d.py), for showing your closest match."""
    p = os.path.join(ROOT, "data", "pros3d", f"{os.path.basename(pid)}.json")
    if not os.path.exists(p):
        raise HTTPException(404, "No 3D for this pro")
    return club3d.add_expected(read_json(p))


@router.get("/api/pro-3d")
def pro_3d() -> FileResponse:
    """Typical pro swing in 3D: median of GolfDB pros (tools/reference/build_pro3d.py)."""
    p = os.path.join(ROOT, "data", "pro_3d.json")
    if not os.path.exists(p):
        raise HTTPException(404, "data/pro_3d.json missing: run python -m tools.reference.build_pro3d")
    return FileResponse(p, media_type="application/json")


@router.get("/api/sessions/{name}/images/{file}")
def image(name: str, file: str) -> FileResponse:
    """A phase photo (address, top, impact...) with the skeleton drawn."""
    p = os.path.join(sdir(name), "images", os.path.basename(file))
    if not os.path.exists(p):
        raise HTTPException(404)
    return FileResponse(p, media_type="image/jpeg")


@router.get("/api/pros/{pid}")
def pro_photos(pid: str) -> dict:
    """One real pro's photos and keypoints, in the shape of one of your swings, for Compare. They are only
    on a computer that built them (tools/reference/build_pro_photos.py)."""
    d = read_json(os.path.join(ROOT, "data", "pros", os.path.basename(pid), "pro.json"))
    if d is None:
        raise HTTPException(404, "No photos of this pro on this computer")
    return d


@router.get("/api/pros/{pid}/{file}")
def pro_photo(pid: str, file: str) -> FileResponse:
    """One photo of a real pro."""
    p = os.path.join(ROOT, "data", "pros", os.path.basename(pid), os.path.basename(file))
    if not (p.endswith(".jpg") and os.path.isfile(p)):
        raise HTTPException(404)
    return FileResponse(p, media_type="image/jpeg")


@router.get("/api/pro-pose")
def pro_pose() -> dict:
    """Typical pro skeleton (median of the GolfDB reference swings) at each swing event."""
    return {k: v for k, v in PRO_POSE.items() if isinstance(v, list)}
