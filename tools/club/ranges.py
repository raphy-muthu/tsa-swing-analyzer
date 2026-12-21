"""Add the swing-plane metrics to data/ranges.json from the GolfDB batch (tools/club/batch.py).

    python tools/club/ranges.py data/club_golfdb.jsonl

noise = how far one reading can be off from frame to frame (median spread of each swing's own
checkpoint frames around their trend), so measurement jitter alone can't raise a score.
"""

import json
import os
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
rows = [json.loads(l) for l in open(sys.argv[1])]
path = os.path.join(ROOT, "data", "ranges.json")
R = json.load(open(path))
for k in ("back", "down"):
    key = f"club_plane_{k}"
    v = np.array([r[key] for r in rows if key in r])
    spread = []
    for r in rows:
        if key not in r:
            continue
        fr = [f for f in r["det"][k]["frames"] if "angle" in f]
        a = np.array([f["angle"] for f in fr])
        t = np.array([f["f"] for f in fr], float)
        if len(a) >= 4:
            res = a - np.polyval(np.polyfit(t, a, 1), t)
            spread.append(np.median(np.abs(res)))
    R[key] = {
        "p15": round(float(np.percentile(v, 15)), 2),
        "p50": round(float(np.median(v)), 2),
        "p85": round(float(np.percentile(v, 85)), 2),
        "n": int(len(v)),
        "noise": round(float(np.median(spread)) * 1.5, 2) if spread else 2.0,
        "p2_5": round(float(np.percentile(v, 2.5)), 2),
        "p97_5": round(float(np.percentile(v, 97.5)), 2),
    }
    print(key, R[key], f"measured on {len(v)}/{len(rows)} swings")
json.dump(R, open(path, "w"), indent=2)
