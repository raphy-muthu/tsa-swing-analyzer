"""3D tour-pro reference data, from MediaPipe world landmarks of the GolfDB swings.

Writes:
  data/pro_3d.json       median pro swing (the "Typical tour pro" ghost)
  data/pro_styles.json   per pro: swing-shape features (swing/style.py) + the 13 metrics, for "pros who swing like you"
  data/pros3d/<id>.json  each pro's swing on one clock, for showing your closest match (not in git; regenerable)

The slow part (pose, ~45 s per pro) is cached in data/world/<id>.npy, so re-runs are quick.
Usage: python -m tools.reference.build_pro3d [N] [--cached-only]     (N pros, default all; 60 fps clips first)
"""

import csv
import json
import os
import sys
import time
from pathlib import Path

import numpy as np

from swing import data, metrics, style, world

ROOT = Path(__file__).resolve().parents[2]  # repository root
SCALE = 0.52  # typical adult torso (shoulders to hips), metres


def doc_for(cid, player, s, extra=None):
    """A pro's swing in the 3D viewer's format: resampled frames on the shared clock, events at fixed frames."""
    return {
        "id": cid,
        "player": player,
        "fps": 60,
        "source": "mediapipe-world",
        "joints": 33,
        "events": {"address": 0, "top": style.SEG, "impact": 2 * style.SEG, "finish": 3 * style.SEG},
        **(extra or {}),
        "frames": np.round(s * SCALE, 4).reshape(len(s), -1).tolist(),
    }


def main(n, cached_only):
    """Build the 3D pro reference files from the first n GolfDB pros (fastest clips first)."""
    rows = [
        r
        for r in csv.DictReader(open(ROOT / "data" / "manifest.csv"))
        if r["status"] == "ok"
        and int(r["id"]) not in data.EXCLUDE
        and (ROOT / "data" / "clips" / f"{r['id']}.mp4").exists()
    ]
    rows.sort(key=lambda r: (-float(r["fps"] or 0), int(r["id"])))
    (ROOT / "data" / "world").mkdir(exist_ok=True)
    (ROOT / "data" / "pros3d").mkdir(exist_ok=True)
    swings, pros = [], []
    for r in rows[:n]:
        t0 = time.time()
        cid = r["id"]
        ev = json.loads(r["events"])
        cache = ROOT / "data" / "world" / f"{cid}.npy"
        f0, f1 = ev["address"], ev["finish"]
        if cache.exists():
            a = np.load(cache)
        elif cached_only:
            continue
        else:
            a, _ = world.world_pose(
                ROOT / "data" / "clips" / f"{cid}.mp4", ROOT / "pose_landmarker_heavy.task", f0, f1
            )
            tmp = cache.with_suffix(".tmp.npy")
            np.save(tmp, a)
            os.replace(tmp, cache)  # atomic: other runs read the cache
        if len(a) < 20 or np.isnan(a[:, 0, 0]).mean() > 0.2:
            print(f"{cid}: pose missing, skipped")
            continue
        pose = np.load(ROOT / "data" / "pose" / f"{cid}.npz")
        lefty = bool(data.is_left_handed(data.fill_nans(pose["px"]), int(pose["wh"][0])))
        a = world.canonical(world.clean(a, float(r["fps"] or 60)), lefty, 0)
        s = style.normalize(a, {k: ev[k] - f0 for k in style.EV})
        s2 = data.load(int(cid))  # 2D metrics, same as data/ranges.json
        m = {k: round(float(v), 4) for k, v in metrics.compute(s2["px"], s2["events"]).items()}
        player = r["player"].title()
        swings.append(s)
        pros.append(
            {
                "id": cid,
                "player": player,
                "lefty": lefty,
                "features": np.round(style.features(s), 4).tolist(),
                "metrics": m,
            }
        )
        (ROOT / "data" / "pros3d" / f"{cid}.json").write_text(
            json.dumps(doc_for(cid, player, s), separators=(",", ":"))
        )
        print(
            f"{cid} {player}{' (lefty)' if lefty else ''}: {len(a)} frames, {time.time() - t0:.0f}s",
            flush=True,
        )
    med = np.median(np.array(swings), axis=0)
    (ROOT / "data" / "pro_3d.json").write_text(
        json.dumps(
            doc_for(
                "pro",
                "Typical tour pro",
                med,
                {"source": "mediapipe-world median", "n": len(pros), "ids": [p["id"] for p in pros]},
            ),
            separators=(",", ":"),
        )
    )
    ranges = json.load(open(ROOT / "data" / "ranges.json"))
    (ROOT / "data" / "pro_styles.json").write_text(
        json.dumps(
            {"n": len(pros), "global_p50": {k: r["p50"] for k, r in ranges.items()}, "pros": pros},
            separators=(",", ":"),
        )
    )
    print(f"data/pro_3d.json, data/pro_styles.json: {len(pros)} pros")


if __name__ == "__main__":
    args = [x for x in sys.argv[1:] if not x.startswith("--")]
    main(int(args[0]) if args else 9999, "--cached-only" in sys.argv)
