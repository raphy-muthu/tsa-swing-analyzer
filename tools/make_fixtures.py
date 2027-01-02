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

# ---- practice ladders and range sessions (swing/practice.py, swing/range.py)
from swing import practice as P  # noqa: E402
from swing import range as RG  # noqa: E402

RANGES = json.load(open(os.path.join(ROOT, "data", "ranges.json")))


def compact(plan):
    """A plan without the drill text (practice-data.json has that): what the parity test compares."""
    return {
        **{k: v for k, v in plan.items() if k != "blocks"},
        "blocks": [
            {
                **{k: v for k, v in b.items() if k != "steps"},
                "steps": [(s["id"], s["name"]) for s in b["steps"]],
            }
            for b in plan["blocks"]
        ],
    }


def fake_metrics(rng, n_off):
    """13 measurements: most near the tour median, n_off of them pushed outside the pro range."""
    keys = [k for k in scoring.METRICS if k in m]
    vals = {k: RANGES[k]["p50"] + rng.normal(scale=0.3) * (RANGES[k]["p85"] - RANGES[k]["p15"]) for k in keys}
    for k in rng.choice(keys, size=n_off, replace=False):
        r = RANGES[k]
        width = r["p97_5"] - r["p2_5"]
        vals[k] = (r["p97_5"] if rng.random() < 0.5 else r["p2_5"]) + rng.choice(
            [-1, 1]
        ) * rng.random() * width
    return {k: float(v) for k, v in vals.items()}


rngf = np.random.default_rng(11)
focus_cases = []
for i in range(40):
    swings = [fake_metrics(rngf, int(rngf.integers(0, 4))) for _ in range(int(rngf.integers(1, 3)))]
    med = {k: float(np.median([s[k] for s in swings])) for k in swings[0]}
    sess, per = scoring.score(med), [scoring.score(s) for s in swings]
    f, reason, warn = RG.choose_focus(sess, per)
    fam = list(P.FAMILIES)[i % len(P.FAMILIES)]
    fm = P.FAMILIES[fam]["metrics"]
    pick = fm[i % len(fm)] if i % 3 else None
    focus_cases.append(
        {
            "session": med,
            "swings": swings,
            "choose": [f, reason, warn],
            "family": fam,
            "metric": pick,
            "focus_for": list(RG.focus_for(sess, fam, pick)),
        }
    )

buckets = ["small", "medium", "large", 10, 37, 123, 200]
plans = []
foci = [None] + [
    {
        "metric": k,
        "label": RG.label(k),
        "urgency": u,
        "issue": "x",
        "family": P.FAMILY_OF[k],
        "side": side,
        "style_note": None,
    }
    for k in P.FAMILY_OF
    for side in (-1, 1)
    for u in (4, 7)
]
for i, f in enumerate(foci):
    bucket, rung = buckets[i % len(buckets)], [None, 1, 2, 3, 4][i % 5]
    plan = RG.build(f, bucket, rung)
    case = {"focus": f, "bucket": bucket, "ladder_rung": rung, "plan": compact(plan)}
    if f:
        cu = [2, 4, 5, 8][i % 4]
        after = RG.build(f, bucket, rung)
        check = RG.adapt(after, cu)
        prog = [
            {"done": j % 3 != 2, "hits": (j * 3) % 7, "misses": (j * 5) % 4 if j % 2 else 0, "feel": None}
            for j in range(len(after["blocks"]))
        ]
        case.update(
            check_urgency=cu,
            adapt=check,
            adapted=compact(after),
            progress=prog,
            summary=RG.summarize(after, prog, check),
        )
    plans.append(case)

dump(
    "range_sessions.json",
    {
        "note": "swing/range.py and swing/practice.py outputs for the JS port (range.js, practice.js).",
        "split": [
            [t, w, RG._split(t, w)]
            for t in range(9, 200, 7)
            for w in ([0.15, 0.30, 0.25, 0.30], [0.12, 0.28, 0.22, 0.20, 0.18])
        ],
        "plans": plans,
        "full_plan": RG.build(foci[5], "medium", None),
        "focus_cases": focus_cases,
        "ladders": {
            f"{fam}|{k}|{side}": {r: [d["id"] for d in ds] for r, ds in P.ladder(fam, k, side).items()}
            for fam, d in P.FAMILIES.items()
            for k in d["metrics"] + [None]
            for side in (-1, 0, 1)
        },
        "club_notes": [
            [fam, c, RG.club_note({"family": fam} if fam else None, c)]
            for fam in [None, *P.FAMILIES]
            for c in (None, *RG.CLUBS)
        ],
        "passed": [[c, s, P.passed(c, s)] for c in range(1, 11) for s in range(1, 11)],
    },
)

# ---- retests and trends (swing/progress.py): invented practice histories, with skipped checks, sessions with
# no fault, other clubs, and sessions built from earlier swings
from swing import progress as PG  # noqa: E402
from swing import tempo as TP  # noqa: E402

rngp = np.random.default_rng(23)
histories = []
for _ in range(60):
    rows, films = [], []
    for i in range(int(rngp.integers(0, 7))):
        name = f"2026-12-{10 + i // 2}_range" + ("2" if i % 2 else "")
        mk = ["hip_bend", "early_extension", "hand_reach"][int(rngp.integers(0, 3))]
        u = {k: int(rngp.integers(1, 11)) for k in ("hip_bend", "early_extension", "hand_reach")}
        if rngp.random() < 0.8:
            films.append({"session": name, "urgency": u})
        club = [None, "driver", "iron"][int(rngp.integers(0, 3))]
        rt = PG.retest(rows, u[mk], name, club)
        cu = int(rngp.integers(1, 11))
        rows.append(
            {
                "session": name,
                "focus": {
                    "metric": mk,
                    "label": RG.label(mk),
                    "family": P.FAMILY_OF[mk],
                    "urgency": u[mk],
                }
                if rngp.random() < 0.85
                else None,
                "start_rung": [None, 1, 2, 3, 4][int(rngp.integers(0, 5))],
                "club": club,
                "drills": [["Towel drill"], [], ["Post up", "Towel drill"]][int(rngp.integers(0, 3))],
                "check": {"urgency": cu, "value": 0.1, "passed": cu <= 3} if rngp.random() < 0.6 else None,
                "retest": rt,
            }
        )
    nu, nc = int(rngp.integers(1, 11)), ["driver", "iron"][int(rngp.integers(0, 2))]
    histories.append(
        {
            "rows": rows,
            "swings": films,
            "due": PG.due(rows),
            "next": [nu, nc, PG.retest(rows, nu, "2026-12-20_range", nc)],
            "trends": PG.trends(films, rows),
        }
    )
picks = []
for f in foci[1:12]:
    for r in (1, 2, 4):
        plan = RG.build(f, "small", None)
        RG.coach_pick(plan, P.all_drills()["setup-reps"], r)
        picks.append({"focus": f, "rung": r, "plan": compact(plan)})
events = [
    {"takeaway": 100, "top": 1000, "impact": 1300},
    {"takeaway": 3133.2, "top": 3767, "impact": 4017},
    {"takeaway": 100, "top": 100, "impact": 90},
    {"top": 100, "impact": 90},
]
dump(
    "progress.json",
    {
        "note": "swing/progress.py, tempo.py and range.coach_pick outputs for the JS ports.",
        "histories": histories,
        "coach_picks": picks,
        "tempo": [[e, TP.ratio(e)] for e in events],
    },
)

# ---- the confidence label (swing/confidence.py): the median pro's setup filmed from every angle
from swing import confidence as CF  # noqa: E402

with open(os.path.join(ROOT, "data", "pro_3d.json")) as f:
    pro = np.array(json.load(f)["frames"][0]).reshape(33, 3)
swings_c = []
for deg in range(-90, 91, 10):
    t = np.radians(deg)
    kp = np.stack([0.5 + (pro[:, 0] * np.cos(t) + pro[:, 2] * np.sin(t)) / 3, 0.5 + pro[:, 1] / 3], axis=1)
    i = deg // 10 + 9
    swings_c.append(
        {
            "score": {"fix_first": {"key": "hip_bend"} if i % 3 else None},
            "keypoints": {"setup": kp.round(4).tolist()},
            "crops": {
                "setup": [10, 20, 10 + (150 if i % 7 == 6 else 900), 20 + (150 if i % 7 == 6 else 900)]
            },
            "impact_source": "audio" if i % 4 else "pose",
            "fps": [30, 60, 240][i % 3],
            "stride": [1, 1, 2][i % 3],
            "missing": [0.0, 0.15][i % 5 == 4],
        }
    )
dump(
    "confidence.json",
    {
        "note": "swing/confidence.py labels for the JS port (confidence.js).",
        "swings": [[s, CF.of_swing(s)] for s in swings_c],
        "sessions": [
            [i, j, CF.of_session(swings_c[i], [swings_c[i], swings_c[j]])]
            for i in range(len(swings_c))
            for j in (0, 9, 10)
        ],
    },
)

# ---- 3D body and style matching (swing/world.py, swing/style.py): the median pro, filmed by a tilted
# phone with jitter and a few missed frames, so cleaning, turning and matching all have work to do
from swing import style as ST  # noqa: E402
from swing import world as WD  # noqa: E402

with open(os.path.join(ROOT, "data", "pro_3d.json")) as f:
    pro_frames = np.array(json.load(f)["frames"]).reshape(-1, 33, 3)[::3]
tilt = np.radians(12)
tilt = np.array([[np.cos(tilt), -np.sin(tilt), 0], [np.sin(tilt), np.cos(tilt), 0], [0, 0, 1]])
rng3 = np.random.default_rng(5)
body = np.round(pro_frames @ tilt.T * 1.1 + rng3.normal(scale=0.01, size=pro_frames.shape), 4)
body[[7, 8, 30]] = np.nan
ev3 = {"address": 0, "top": 20, "impact": 40, "finish": 60}


def mirror3(b):
    """The same swing by a left-hander: flipped across the target line, left and right points swapped."""
    b = b * [-1, 1, 1]
    for i, j in data.SWAP:
        b[:, [i, j]] = b[:, [j, i]]
    return b


cases3 = {}
for left in (False, True):
    a3 = WD.canonical(WD.clean(mirror3(body) if left else body, 60), left, 0)
    doc = {"frames": a3.reshape(len(a3), -1).tolist(), "events": ev3}
    cases3["lefty" if left else "righty"] = {"frames": doc["frames"][::20], "match": ST.match(doc)}
dump(
    "world_style.json",
    {
        "note": "swing/world.py and swing/style.py outputs for the JS ports (world.js, style.js).",
        "body": [nan_to_none(f) for f in body],
        "events": ev3,
        **cases3,
        "shifted": ST.shifted(RANGES, cases3["righty"]["match"]),
    },
)

# ---- the drill library as the Python server sends it (routes/drills.py), for local/server.js.
# Uses an empty sessions folder, so the answers don't depend on whose swings are on this computer.
# Diagram paths are only attached when web/dist has them: run `cd web && npm run build` first.
import tempfile  # noqa: E402

os.environ["SWING_SESSIONS"] = tempfile.mkdtemp()
from routes import drills as DR  # noqa: E402

dump(
    "api_drills.json",
    {
        "note": "routes/drills.py answers with no sessions yet, for the browser server (local/server.js).",
        "drills": DR.drills(),
        "drill": {
            i: DR.drill_detail(i) for i in ("setup-reps", "post-up-at-impact", "new-target-every-ball")
        },
    },
)
