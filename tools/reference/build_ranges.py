"""Target ranges = 15th-85th percentile of each metric across the GolfDB pros.
Uses GolfDB's labeled frames (most accurate) for the reference."""

import json

import numpy as np

from swing import data, metrics

vals = {}
for cid in data.all_ids():
    s = data.load(cid)
    for k, v in metrics.compute(s["px"], s["events"]).items():
        vals.setdefault(k, []).append(v)
ranges = {
    k: {
        "p15": round(float(np.percentile(v, 15)), 3),
        "p50": round(float(np.median(v)), 3),
        "p85": round(float(np.percentile(v, 85)), 3),
        "n": len(v),
    }
    for k, v in vals.items()
}
json.dump(ranges, open("data/ranges.json", "w"), indent=2)
print(f"{'metric':26s}{'p15':>8s}{'median':>8s}{'p85':>8s}")
for k, r in ranges.items():
    print(f"{k:26s}{r['p15']:8.2f}{r['p50']:8.2f}{r['p85']:8.2f}")
