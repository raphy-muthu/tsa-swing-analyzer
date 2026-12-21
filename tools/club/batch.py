"""Swing plane for the GolfDB tour swings (stored pose + labeled address/top/impact), one JSON line
per clip, plus a review mosaic: the checkpoint frame of each clip with the found shaft drawn.

    python tools/club/batch.py out.jsonl [mosaic.jpg] [--n 40] [--workers 4]
"""

import json
import os
import sys
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
import cv2
import numpy as np

from swing import club, data

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def one(cid):
    """Run swing/club.py on one GolfDB swing using its labelled events. Returns the readings or the error."""
    try:
        d = data.load(cid)
        W = int(np.load(os.path.join(ROOT, "data", "pose", f"{cid}.npz"))["wh"][0])
        px = data.mirror(d["px"], W) if d["lefty"] else d["px"]  # back to clip pixels
        e = d["events"]
        ev = {"address": e["address"], "takeaway": e["address"], "top": e["top"], "impact": e["impact"]}
        idx = np.arange(len(px))
        clip = os.path.join(ROOT, "data", "clips", f"{cid}.mp4")
        m, det = club.measure(clip, px, idx, ev, d["lefty"])
        return {"id": cid, "lefty": d["lefty"], **m, "det": det}
    except Exception as ex:
        return {"id": cid, "error": repr(ex)}


def mosaic(rows, out):
    """A contact sheet of every swing's back and down checkpoint frames with the found shaft drawn."""
    tiles = []
    for r in rows:
        clip = os.path.join(ROOT, "data", "clips", f"{r['id']}.mp4")
        det = r.get("det", {})
        for k in ("back", "down"):
            fr = det.get(k, {}).get("frames", [])
            c = next((f for f in fr if f["f"] == det[k]["f"]), fr[len(fr) // 2] if fr else None)
            f = c["f"] if c else det.get(k, {}).get("f")
            if f is None:
                continue
            im = club._grab(clip, [f]).get(f)
            if im is None:
                continue
            im = im.astype(np.uint8)
            if c:
                p0, u = np.array(c["p0"]), np.array(c["u"])
                cv2.line(im, tuple(map(int, p0)), tuple(map(int, p0 + u * 600)), (0, 0, 255), 4)
            if det.get("ball"):
                cv2.circle(im, tuple(map(int, det["ball"])), 10, (0, 255, 255), 3)
            v = r.get(f"club_plane_{k}")
            cv2.putText(
                im,
                f"{r['id']} {k} {'-' if v is None else f'{v:+.0f}'}",
                (8, 44),
                cv2.FONT_HERSHEY_SIMPLEX,
                1.4,
                (255, 255, 255),
                4,
            )
            s = 300 / im.shape[0]
            im = cv2.resize(im, None, fx=s, fy=s)
            tiles.append(
                cv2.copyMakeBorder(im, 0, 0, 0, max(0, 340 - im.shape[1]), cv2.BORDER_CONSTANT)[:, :340]
            )
    while len(tiles) % 8:
        tiles.append(np.zeros_like(tiles[0]))
    cv2.imwrite(out, np.vstack([np.hstack(tiles[i : i + 8]) for i in range(0, len(tiles), 8)]))


if __name__ == "__main__":
    a = sys.argv[1:]
    n = int(a[a.index("--n") + 1]) if "--n" in a else None
    w = int(a[a.index("--workers") + 1]) if "--workers" in a else 4
    pos = [x for i, x in enumerate(a) if not x.startswith("--") and (i == 0 or not a[i - 1].startswith("--"))]
    ids = data.all_ids()
    if n:
        ids = ids[:: max(1, len(ids) // n)][:n]
    rows = []
    with Pool(w, maxtasksperchild=10) as p, open(pos[0], "w") as f:
        for i, r in enumerate(p.imap_unordered(one, ids), 1):
            rows.append(r)
            f.write(json.dumps(r) + "\n")
            f.flush()
            print(
                f"{i}/{len(ids)} {r['id']}",
                r.get("club_plane_back"),
                r.get("club_plane_down"),
                r.get("error", ""),
                flush=True,
            )
    ok = [r for r in rows if "error" not in r]
    for k in ("club_plane_back", "club_plane_down"):
        v = np.array([r[k] for r in ok if k in r])
        print(
            k,
            f"{len(v)}/{len(rows)}",
            "p15/50/85:",
            np.percentile(v, [15, 50, 85]).round(1) if len(v) else "-",
        )
    print("errors:", [r["id"] for r in rows if "error" in r])
    if len(pos) > 1:
        mosaic(ok, pos[1])
