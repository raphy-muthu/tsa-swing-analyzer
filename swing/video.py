"""Phone-clip input: pose with real timestamps, audio track, impact from sound."""

import subprocess

import cv2
import numpy as np

SPEED_OF_SOUND = 343.0  # m/s
VIDEO_EXT = (".mov", ".mp4", ".m4v", ".webm")  # .webm: live camera in desktop Chrome


def fill_skipped(rows: list[np.ndarray | None]) -> np.ndarray:
    """rows: one landmark array per frame, None for a frame that wasn't read. Skipped frames get the
    point between the frames read on each side. Frames read with no golfer stay NaN, and so do the
    skipped ones next to them, so the "no golfer found" check still works."""
    read = [k for k, r in enumerate(rows) if r is not None]
    out = np.array(
        [rows[k] if rows[k] is not None else np.full_like(rows[read[0]], np.nan) for k in range(len(rows))]
    )
    for a, b in zip(read, read[1:]):
        for k in range(a + 1, b):
            u = (k - a) / (b - a)
            out[k] = out[a] * (1 - u) + out[b] * u
    return out


def run_pose(
    path: str,
    model_path: str,
    stride: int = 2,
    window_ms: tuple[float, float] | None = None,
    every_ms: tuple[float, float] | None = None,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, tuple[int, int], float, np.ndarray]:
    """MediaPipe on every `stride`-th frame. 240 fps slo-mo has far more frames than phase
    detection needs; stride 2 (=120 fps) halves the run time.
    window_ms: (start, end) to run pose only inside that time range (frames outside are decoded
    but skipped, which is cheap).
    every_ms: (start, end) of the fast part of the swing. When given, only every other frame is read
    outside it and the ones between are filled in, which nearly halves the time. The body moves slowly
    there; near impact every frame counts. Returns px (frames x 33 x 3, pixels), vis, frame indices,
    timestamps (ms), (w, h), fps, and the 3D body (frames x 33 x 3, metres, hip-centred) for
    swing/world.py: the model gives both at once, and running it is nearly all of the analysis time."""
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions
    from mediapipe.tasks.python.vision import PoseLandmarker, PoseLandmarkerOptions, RunningMode

    opts = PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=model_path), running_mode=RunningMode.VIDEO, num_poses=1
    )
    cap = cv2.VideoCapture(str(path))
    W, H = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 240.0
    px, vis, idx, ts, body = [], [], [], [], []
    last_ms = -1
    with PoseLandmarker.create_from_options(opts) as lm:
        i = 0
        while True:
            ok, bgr = cap.read()
            if not ok:
                break
            t = cap.get(cv2.CAP_PROP_POS_MSEC)
            t = t if t > 0 or i == 0 else i * 1000.0 / fps  # some containers report 0
            inside = window_ms is None or window_ms[0] <= t <= window_ms[1]
            if window_ms is not None and t > window_ms[1]:
                break
            if i % stride == 0 and inside:
                idx.append(i)
                ts.append(t)
                skip = every_ms is not None and len(idx) % 2 == 0 and not every_ms[0] <= t <= every_ms[1]
                if skip:
                    px.append(None)
                    vis.append(None)
                    body.append(None)
                    i += 1
                    continue
                ms = max(int(round(t)), last_ms + 1)
                last_ms = ms  # MediaPipe needs increasing ms
                res = lm.detect_for_video(
                    mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)), ms
                )
                if res.pose_landmarks:
                    p = res.pose_landmarks[0]
                    px.append([[l.x * W, l.y * H, l.z * W] for l in p])
                    vis.append([l.visibility for l in p])
                else:
                    px.append(np.full((33, 3), np.nan))
                    vis.append(np.zeros(33))
                body.append(
                    [[l.x, l.y, l.z] for l in res.pose_world_landmarks[0]]
                    if res.pose_world_landmarks
                    else np.full((33, 3), np.nan)
                )
            i += 1
    cap.release()
    if px and px[-1] is None:  # nothing after it to fill it in from
        for v in (px, vis, body, idx, ts):
            v.pop()
    px, vis, body = (
        fill_skipped([None if r is None else np.array(r, float) for r in v]) for v in (px, vis, body)
    )
    return px, vis, np.array(idx), np.array(ts, float), (W, H), fps, body


def read_audio(path: str, sr: int = 48000) -> np.ndarray | None:
    """Mono audio as float array, or None if the clip has no audio track."""
    import imageio_ffmpeg

    cmd = [
        imageio_ffmpeg.get_ffmpeg_exe(),
        "-v",
        "error",
        "-i",
        str(path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(sr),
        "-f",
        "s16le",
        "-",
    ]
    r = subprocess.run(cmd, capture_output=True)
    if r.returncode != 0 or len(r.stdout) < sr // 10:
        return None
    return np.frombuffer(r.stdout, np.int16).astype(np.float32) / 32768.0


def onsets(audio: np.ndarray, sr: int = 48000, hop_ms: float = 1.0) -> list[tuple[float, float]]:
    """Sharp-sound detector. A club hitting a ball is a click: almost all its energy is high
    frequency and it starts within a millisecond. So: crude high-pass (first difference),
    energy per 1 ms, then the jump in energy from one ms to the next.
    Returns (times_ms, strength) of candidate clicks, strongest first."""
    hp = np.diff(audio, prepend=audio[:1])
    hop = int(sr * hop_ms / 1000)
    n = len(hp) // hop
    env = np.sqrt((hp[: n * hop].reshape(n, hop) ** 2).mean(1))
    rise = np.maximum(0, np.diff(env, prepend=env[:1]))
    thr = np.median(rise) + 8 * (np.percentile(rise, 90) - np.median(rise) + 1e-9)
    peaks = [
        i for i in range(1, n - 1) if rise[i] > thr and rise[i] >= rise[i - 1] and rise[i] >= rise[i + 1]
    ]
    peaks = sorted(peaks, key=lambda i: -rise[i])
    return [(i * hop_ms, float(rise[i])) for i in peaks]


def first_strong_click(audio: np.ndarray, sr: int = 48000) -> float | None:
    """Impact time with no pose to go on: the earliest click at least 40% as strong as the loudest.
    (The ball hitting a sim screen is a later, sometimes louder, click.)"""
    clicks = onsets(audio, sr)
    if not clicks:
        return None
    top = max(s for _, s in clicks)
    return min(t for t, s in clicks if s >= 0.4 * top)


def impact_time_from_audio(
    audio: np.ndarray, near_ms: float, sr: int = 48000, window_ms: float = 250
) -> float | None:
    """Impact = the EARLIEST strong click near where pose thinks impact is. In a simulator the
    ball hitting the screen makes a second click ~30-60 ms later, so 'loudest' can be wrong.
    Returns the click time (ms, audio clock) or None."""
    cands = [(t, s) for t, s in onsets(audio, sr) if abs(t - near_ms) <= window_ms]
    if not cands:
        return None
    top = max(s for _, s in cands)
    strong = [t for t, s in cands if s >= 0.4 * top]
    return min(strong)


def sound_delay_ms(distance_m: float) -> float:
    """How late the impact sound reaches a phone distance_m metres away, in milliseconds."""
    return 1000.0 * distance_m / SPEED_OF_SOUND
