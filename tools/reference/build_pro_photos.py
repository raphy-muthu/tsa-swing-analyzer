"""Photos of real tour pros for the Compare view on the Analysis tab, from the GolfDB clips.

Writes data/pros/<id>/: one photo per position, and pro.json in the same shape as one of the golfer's own
swings (images, keypoints, crops, plane), so the app draws both with the same code.

These are frames of other people's broadcast video. They stay on this computer (data/pros/ is not in git)
and must not be published. Without them the app compares with the drawn typical pro.

Usage: python -m tools.reference.build_pro_photos [folder with clips/ and pose/, default data/]
"""

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from swing import club, data, pipeline

ROOT = Path(__file__).resolve().parents[2]  # repository root
OUT = ROOT / "data" / "pros"
HEIGHT = 720
EVENT = {  # position in the app -> GolfDB event
    "setup": "address",
    "top": "top",
    "impact": "impact",
    "plane_back": "mid_backswing",
    "plane_down": "mid_downswing",
}


def build(src, pro, plane):
    """Write one pro's photos and pro.json. Returns the pro's id, or None when the clip is missing."""
    data.ROOT = str(src)
    cid = pro["id"]
    clip = Path(src) / "clips" / f"{cid}.mp4"
    if not clip.exists():
        return None
    d = data.load(int(cid))
    px = data.unmirrored(int(cid)) if d["lefty"] else d["px"]
    (OUT / cid).mkdir(parents=True, exist_ok=True)
    doc = {"id": cid, "player": pro["player"], "lefty": d["lefty"], "plane": plane}
    doc |= {"images": {}, "keypoints": {}, "crops": {}}
    for ph, event in EVENT.items():
        way = ph.removeprefix("plane_")
        f = (plane.get(way) or {}).get("f", d["events"][event])  # the frame the club was found in
        jpg, kp, _drawn, box = pipeline.frame_assets(clip, f, px[f], HEIGHT)
        if not jpg:
            continue
        (OUT / cid / f"{ph}.jpg").write_bytes(jpg)
        doc["images"][ph], doc["keypoints"][ph], doc["crops"][ph] = f"{ph}.jpg", kp, box
    doc["metrics"] = pro["metrics"]
    (OUT / cid / "pro.json").write_text(json.dumps(doc, separators=(",", ":")))
    return cid


def main(src):
    pros = json.loads((ROOT / "data" / "pro_styles.json").read_text())["pros"]
    planes = {}
    for line in open(ROOT / "data" / "club_golfdb.jsonl"):
        r = json.loads(line)
        planes[str(r["id"])] = r
    jobs = []
    for p in pros:
        r = planes.get(p["id"], {})
        plane = club.overlay(r.get("det") or {})
        clubs = {k: r[k] for k in ("club_plane_back", "club_plane_down") if r.get(k) is not None}
        jobs.append((src, {**p, "metrics": {**p["metrics"], **club.trusted(clubs, plane)}}, plane))
    with ProcessPoolExecutor(max(1, (os.cpu_count() or 2) // 2)) as ex:
        done = [c for c in ex.map(build, *zip(*jobs)) if c]
    print(f"{len(done)} of {len(pros)} pros in {OUT}")


if __name__ == "__main__":
    main(os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else str(ROOT / "data"))
