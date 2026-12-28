"""Check-in swings: score ONE measurement on 1-3 quick clips.

  python checkin.py <out_dir> <metric_key> clip1 [clip2 clip3] [--distance 3.5]

Writes <out_dir>/result.json: the measurement's value on each clip, the median, and its
urgency against the pro range. The rung decision is made by the server (it knows the ladder).
"""

import argparse
import json
import os

import numpy as np

import report
from swing import pipeline, scoring, style

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("metric")
ap.add_argument("clips", nargs="+")
ap.add_argument("--distance", type=float, default=3.5)
ap.add_argument("--model", default=pipeline.DEFAULT_MODEL)
ap.add_argument(
    "--shift",
    type=float,
    default=0.0,
    help="range re-centring for the pros who swing like you (swing/style.py)",
)
a = ap.parse_args()
R = scoring.load_ranges()
R = style.shifted(R, {"shift": {a.metric: a.shift}})  # judged like the session that set the focus
per = []
for k, clip in enumerate(a.clips, 1):
    try:
        r = pipeline.analyze_clip(clip, a.model, 0.0, a.distance, fast=True)
    except Exception:
        r = {"error": "couldn't read this clip"}
    if "error" not in r and a.metric not in r["metrics"]:
        r = {"error": "couldn't see the club clearly"}
    if "error" in r:
        per.append({"clip": os.path.basename(clip), "error": r["error"]})
    else:
        v = r["metrics"][a.metric]
        per.append(
            {
                "clip": os.path.basename(clip),
                "value": v,
                "urgency": scoring.round_score(scoring.urgency(v, R[a.metric])[0]),
                "impact_source": r["impact_source"],
            }
        )
    print(f"[{k}/{len(a.clips)}] {os.path.basename(clip)}", flush=True)
    if "error" not in r and "visual" not in globals():
        # photos of the first readable check swing, for the You vs. Pro picture on the result
        img_dir = os.path.join(a.out, "..", "images")
        os.makedirs(img_dir, exist_ok=True)
        visual = {"images": {}, "keypoints": {}, "crops": {}}
        for ph, _, fk in report.PHASES:
            jpg, kp, _img, box = pipeline.frame_assets(clip, r["event_frames"][fk], r["_px"][r["events"][fk]])
            if jpg:
                fn = f"check_{ph}.jpg"
                open(os.path.join(img_dir, fn), "wb").write(jpg)
                visual["images"][ph] = fn
                visual["keypoints"][ph] = kp
                visual["crops"][ph] = box
ok = [p for p in per if "value" in p]
if not ok:
    raise SystemExit("no swings analyzed: " + "; ".join(sorted({p["error"] for p in per})))
med = float(np.median([p["value"] for p in ok]))
u, side = scoring.urgency(med, R[a.metric])
json.dump(
    {
        "metric": a.metric,
        "value": round(med, 3),
        "urgency": scoring.round_score(u),
        "clips": per,
        "visual": globals().get("visual"),
    },
    open(os.path.join(a.out, "result.json"), "w"),
    indent=2,
)
print("done")
