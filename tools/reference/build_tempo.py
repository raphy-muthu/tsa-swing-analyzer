"""Tour tempo -> data/tempo.json: backswing time / downswing time on GolfDB's labelled frames.

Needs only data/manifest.csv, which is in git. Then run tools/export_practice_data.py.

Usage: python -m tools.reference.build_tempo
"""

import csv
import json

import numpy as np

from swing import data, tempo

PATH = "data/tempo.json"


def main():
    """Measure the tempo of every tour swing the other ranges use, and write its percentiles."""
    with open("data/manifest.csv") as f:
        rows = [r for r in csv.DictReader(f) if r["status"] == "ok" and int(r["id"]) not in data.EXCLUDE]
    values = [v for r in rows if (v := tempo.ratio(json.loads(r["events"]), "address"))]
    p15, p50, p85 = np.percentile(values, [15, 50, 85]).round(1).tolist()
    with open(PATH, "w") as f:
        json.dump({"p15": p15, "p50": p50, "p85": p85, "n": len(values)}, f, indent=2)
        f.write("\n")
    print(PATH, p15, p50, p85, len(values))


if __name__ == "__main__":
    main()
