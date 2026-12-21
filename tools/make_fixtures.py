"""Reference outputs from the Python engine, for checking the JavaScript port (web/src/engine).

    .venv/bin/python tools/make_fixtures.py

Writes JSON files to web/src/engine/__fixtures__/. The JS tests (cd web && npm test) load them
and check that the JS engine gives the same numbers. Rerun this after changing the Python engine.
Needs only numpy and scipy (no MediaPipe, no OpenCV): the swing comes from saved pose data.
"""

import base64
import json
import os
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from swing import data, metrics, scoring, signals, video  # noqa: E402
from swing.phases import detect_phases  # noqa: E402

OUT = os.path.join(ROOT, "web", "src", "engine", "__fixtures__")
os.makedirs(OUT, exist_ok=True)


def dump(name, obj):
    path = os.path.join(OUT, name)
    with open(path, "w") as f:
        json.dump(obj, f, separators=(",", ":"))
    print("wrote", os.path.relpath(path, ROOT), f"({os.path.getsize(path) // 1024} KB)")


def nan_to_none(a):
    return [[None if np.isnan(v) else float(v) for v in row] for row in a]


# ---- building blocks: smoothing, gradient, moving average
rng = np.random.default_rng(7)
x1 = np.cumsum(rng.normal(size=40))
x2 = np.cumsum(rng.normal(size=(40, 2)), axis=0)
x_short = np.cumsum(rng.normal(size=8))
speed = np.abs(rng.normal(size=30))
dump(
    "smoothing.json",
    {
        "x1": x1.tolist(),
        "x1_win11": signals.smooth(x1, 11).tolist(),
        "x1_win15": signals.smooth(x1, 15).tolist(),
        "x2": x2.tolist(),
        "x2_win11": signals.smooth(x2, 11).tolist(),
        "x_short": x_short.tolist(),
        "x_short_win11": signals.smooth(x_short, 11).tolist(),
        "x1_gradient": np.gradient(x1).tolist(),
        "speed": speed.tolist(),
        "speed_ma9": np.convolve(speed, np.ones(9) / 9, "same").tolist(),
    },
)

# ---- one real swing, from the pose saved in the repo (2026-11-03_test, IMG_1384)
z = np.load(os.path.join(ROOT, "sessions", "2026-11-03_test", "results", "IMG_1384_pose_s1.npz"))
px_raw, ts, (W, H) = z["px"], z["ts"], tuple(int(v) for v in z["wh"])
px = data.fill_nans(px_raw)
lefty = bool(data.is_left_handed(px, W))
pxm = data.mirror(px, W) if lefty else px
sig = signals.hand_signals(pxm, 11)
ev_phone = detect_phases(pxm, impact_offset=0)
ev_golfdb = detect_phases(pxm)
m = metrics.compute(pxm, ev_phone)
sc = scoring.score(m)
dump(
    "swing_img1384.json",
    {
        "note": "Pose (pixels, x/y only) from sessions/2026-11-03_test, with Python's results at each step.",
        "W": W,
        "H": H,
        "ts": ts.tolist(),
        "px": [nan_to_none(f[:, :2]) for f in px_raw],
        "lefty": lefty,
        "torso_len": signals.torso_len(pxm),
        "height": sig["height"].tolist(),
        "speed": sig["speed"].tolist(),
        "x": sig["x"].tolist(),
        "events_phone": {k: int(v) for k, v in ev_phone.items()},
        "events_golfdb": {k: int(v) for k, v in ev_golfdb.items()},
        "metrics": m,
        "score": {
            "phases": sc["phases"],
            "overall": sc["overall"],
            "ranked": sc["ranked"],
            "fix_first": sc["fix_first"]["key"] if sc["fix_first"] else None,
            "metrics": {
                i["key"]: {"urgency_raw": i["urgency_raw"], "rank_urgency": i["rank_urgency"]}
                for i in sc["metrics"]
            },
        },
    },
)

# ---- impact by sound: synthetic audio with a club click, a louder sim-screen click 30 ms
# later, and a weak click (a footstep) much later. Same rules as a real range recording.
sr = 48000
a = rng.normal(scale=0.002, size=int(1.5 * sr))
for t_ms, amp in ((400, 0.6), (430, 0.9), (1100, 0.15)):
    i = int(t_ms * sr / 1000)
    n = np.arange(240)
    a[i : i + 240] += amp * np.exp(-n / 40) * np.sign(rng.normal(size=240))
pcm = np.clip(a * 32767, -32768, 32767).astype(np.int16)
audio = pcm.astype(np.float32) / 32768.0  # exactly what video.read_audio returns
dump(
    "audio_synthetic.json",
    {
        "sr": sr,
        "pcm_int16_b64": base64.b64encode(pcm.tobytes()).decode(),
        "onsets": [[t, s] for t, s in video.onsets(audio)][:20],
        "first_strong_click": video.first_strong_click(audio),
        "impact_near_420": video.impact_time_from_audio(audio, 420.0),
        "impact_near_1500": video.impact_time_from_audio(audio, 1500.0),
        "sound_delay_3_5": video.sound_delay_ms(3.5),
    },
)
