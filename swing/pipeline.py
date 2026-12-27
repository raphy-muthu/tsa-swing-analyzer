"""Phone clip -> pose -> phases (impact from sound) -> metrics -> urgency scores."""

import cv2
import numpy as np

from . import club, data, metrics, scoring, video
from .phases import detect_phases

DEFAULT_MODEL = "pose_landmarker_heavy.task"


def auto_stride(path: str, target_fps: int = 120) -> int:
    """Process ~120 frames/s: stride 2 for 240 fps slo-mo, 1 for 60 fps. Fewer frames than that
    makes phase timing (and so every metric) less precise."""
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 60
    cap.release()
    if not 0 < fps <= 300:  # browser recordings (webm) often report a bogus rate like 1000
        return 1
    return max(1, int(round(fps / target_fps)))


FAST_PART = (550, 60)  # ms before and after the impact sound: the downswing, where every frame is read
LIGHT_FPS = 100  # only skip frames when this many a second are left to choose from (not 60 fps clips)


def fast_part(path: str, stride: int, click_ms: float | None) -> tuple[float, float] | None:
    """The (start, end) ms run_pose must read in full, or None to read everything."""
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 0
    cap.release()
    if click_ms is None or not LIGHT_FPS <= fps / stride <= 300:
        return None
    return click_ms - FAST_PART[0], click_ms + FAST_PART[1]


TIMING_ERRORS = ("the video starts after the swing began", "the video stops at impact")


def analyze_clip(
    path: str,
    model: str = DEFAULT_MODEL,
    av_offset_ms: float = 0.0,
    distance_m: float = 3.5,
    stride: int | None = None,
    cache: str | None = None,
    fast: bool = False,
    _window: bool = False,
) -> dict:
    """cache: .npz path ('{stride}' is filled in); pose is saved there and reused next time.
    stride None = automatic (see auto_stride).
    fast: find impact by sound first and run pose only from 2.2 s before to 0.9 s after it
    (range sessions and the swing check), reading every other frame before the downswing
    (see fast_part). Falls back to the whole clip if there's no clear click, or if the click it
    found wasn't this swing (the swing timing checks fail)."""
    if fast:
        r = analyze_clip(path, model, av_offset_ms, distance_m, stride, cache, fast=False, _window=True)
        # The loudest click wasn't this swing (someone else's shot, a beep): read the whole clip.
        if "error" in r and r["error"] in TIMING_ERRORS:
            r = analyze_clip(
                path,
                model,
                av_offset_ms,
                distance_m,
                stride,
                cache.replace("_fast", "_full") if cache and "_fast" in cache else None,
                fast=False,
            )
        return r
    import os

    stride = stride or auto_stride(path)
    if cache:
        cache = cache.replace("{stride}", str(stride))
    if cache and os.path.exists(cache):
        z = np.load(cache)
        px_raw, idx, ts, (W, H), fps = z["px"], z["idx"], z["ts"], tuple(z["wh"]), float(z["fps"])
        body = z["body"] if "body" in z else None  # caches from before the shared pass have no 3D
    else:
        window = every = None
        if _window:
            a = video.read_audio(path)
            t = video.first_strong_click(a) if a is not None else None
            window = (t - 2200, t + 900) if t is not None else None
            every = fast_part(path, stride, t)
        px_raw, vis, idx, ts, (W, H), fps, body = video.run_pose(path, model, stride, window, every)
        if cache:
            np.savez(cache, px=px_raw, idx=idx, ts=ts, wh=(W, H), fps=fps, body=body)
    missing = float(np.isnan(px_raw[:, 0, 0]).mean())
    if missing > 0.3:
        return {"clip": str(path), "error": "no golfer found in most frames"}
    px = data.fill_nans(px_raw)
    lefty = bool(data.is_left_handed(px, W))
    pxm = data.mirror(px, W) if lefty else px

    ev = detect_phases(pxm, impact_offset=0)  # pose-only first pass
    impact_src = "pose"
    audio = video.read_audio(path)
    if audio is not None:
        t_click = video.impact_time_from_audio(audio, ts[ev["impact"]])
        if t_click is not None:
            t_imp = t_click - video.sound_delay_ms(distance_m) - av_offset_ms
            ev["impact"] = int(np.argmin(np.abs(ts - t_imp)))
            impact_src = "audio"

    # A clip that misses the setup or stops at impact can't be measured: setup and follow-through
    # metrics would come from the wrong frames (a clip starting mid-backswing scored a 10).
    if ts[ev["top"]] - ts[0] < 600:  # no room for a whole backswing (a slow pro takes ~0.8 s)
        return {"clip": str(path), "error": TIMING_ERRORS[0]}
    if ts[-1] - ts[ev["impact"]] < 150:
        return {"clip": str(path), "error": TIMING_ERRORS[1]}

    m = metrics.compute(pxm, ev)
    plane = {}
    try:  # swing plane from the shaft; optional, never fatal
        cm, det = club.measure(path, px, idx, ev, lefty)
        m.update(cm)
        plane = club.overlay(det)
    except Exception as ex:
        plane = {"why": f"club: {ex}"}
    sc = scoring.score(m)
    return {
        "clip": str(path),
        "lefty": lefty,
        "fps": round(fps, 2),
        "stride": stride,
        "events": {k: int(v) for k, v in ev.items()},
        "event_frames": {k: int(idx[v]) for k, v in ev.items()},  # frame numbers in the clip
        "event_ms": {k: round(float(ts[v]), 1) for k, v in ev.items()},
        "impact_source": impact_src,
        "missing": round(missing, 3),  # share of frames with no body found
        "metrics": m,
        "score": sc,
        "plane": plane,
        "_px": px,
        "_idx": idx,
        "_body": body,
        "_wh": (W, H),
    }


def clap_time_from_pose(px: np.ndarray, ts: np.ndarray) -> float:
    """Clap = hands moving together fast, then meeting. Find the fastest closing of the
    wrist-to-wrist gap, then the first point after it where the gap stops shrinking."""
    from .signals import smooth

    gap = smooth(np.linalg.norm(px[:, 15, :2] - px[:, 16, :2], axis=1), 5)
    closing = -np.gradient(gap)
    i = int(np.argmax(closing))
    while i + 1 < len(gap) and gap[i + 1] < gap[i]:
        i += 1
    return float(ts[i])


def calibrate_clap(path: str, model: str = DEFAULT_MODEL, distance_m: float = 3.5) -> float | None:
    """A/V offset from the clap clip: video time when the hands meet vs audio time of the clap.
    offset > 0 means the audio track runs late. Subtract it from every impact click."""
    px, vis, idx, ts, wh, fps, _ = video.run_pose(path, model, stride=1)
    t_video = clap_time_from_pose(data.fill_nans(px), ts)
    audio = video.read_audio(path)
    if audio is None:
        return None
    clicks = video.onsets(audio)
    if not clicks:
        return None
    t_audio = clicks[0][0]  # strongest sharp sound = the clap
    return round(t_audio - video.sound_delay_ms(distance_m) - t_video, 1)


def frame_assets(
    path: str, frame_no: int, p: np.ndarray, height: int = 900
) -> tuple[bytes | None, list | None, str | None, list[int] | None]:
    """For the app: clean cropped frame (JPEG bytes) + the 33 keypoints normalized to that crop + the crop box
    (x, y in 0..1, None where not detected), so the app draws the skeleton itself.
    Also returns the skeleton-drawn base64 image for the standalone HTML report."""
    from report import crop_box, draw_skeleton

    cap = cv2.VideoCapture(str(path))
    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_no)
    ok, f = cap.read()
    cap.release()
    if not ok:
        return None, None, None, None
    x0, y0, x1, y1 = crop_box(f.shape, p)
    crop = f[y0:y1, x0:x1]
    scale = height / crop.shape[0]
    crop = cv2.resize(crop, (int(crop.shape[1] * scale), height), interpolation=cv2.INTER_AREA)
    jpg = cv2.imencode(".jpg", crop, [cv2.IMWRITE_JPEG_QUALITY, 85])[1].tobytes()
    kp = [
        None
        if np.isnan(q[0])
        else [round(float((q[0] - x0) / (x1 - x0)), 4), round(float((q[1] - y0) / (y1 - y0)), 4)]
        for q in p
    ]
    # the crop box (source pixels) lets the app line up phases exactly (address vs impact)
    return jpg, kp, draw_skeleton(f.copy(), p, 420), [int(x0), int(y0), int(x1), int(y1)]


def frame_image(path: str, frame_no: int, px_row: np.ndarray, height: int = 420) -> str | None:
    """One video frame with the pose skeleton drawn on it, scaled to `height` (None if unreadable)."""
    from report import draw_skeleton

    cap = cv2.VideoCapture(str(path))
    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_no)
    ok, f = cap.read()
    cap.release()
    if not ok:
        return None
    return draw_skeleton(f, px_row, height)
