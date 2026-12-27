"""Tour ranges -> data/ranges.json: percentiles of each measurement across the GolfDB pros.

Uses GolfDB's labelled frames (most accurate) for the reference. Every measurement gets all five percentiles
scoring needs, and keeps the noise value and the club-plane ranges already in the file: those are
measured by other tools (tools/club/). Needs the pose files in data/pose (not in git).

Usage: python -m tools.reference.build_ranges
"""

import json

from swing import data, metrics, refstats

PATH = "data/ranges.json"


def main():
    """Measure every tour swing and rewrite data/ranges.json."""
    with open(PATH) as f:
        old = json.load(f)
    values = {}
    for cid in data.all_ids():
        s = data.load(cid)
        for k, v in metrics.compute(s["px"], s["events"]).items():
            values.setdefault(k, []).append(v)
    if not values:
        raise SystemExit("no pose files in data/pose: run python -m tools.reference.extract_pose first")
    ranges = old | {k: refstats.summarize(v, old.get(k)) for k, v in values.items()}
    with open(PATH, "w") as f:
        json.dump(ranges, f, indent=2)
    print(f"{'metric':26s}" + "".join(f"{p:>8s}" for p in refstats.PERCENTILES))
    for k, r in ranges.items():
        print(f"{k:26s}" + "".join(f"{r[p]:8.2f}" for p in refstats.PERCENTILES))


if __name__ == "__main__":
    main()
