"""Find the shaft in one clip and draw a contact sheet: the address shaft (the plane) and the frames
around both checkpoints, with the found shaft (red), its extension (green), the ball (yellow) and
the angle on every tile.

    python tools/club/sheet.py <clip> [out.jpg]
"""

import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
import cv2
import numpy as np

from swing import club, pipeline

clip = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.splitext(os.path.basename(clip))[0] + "_club.jpg"
tag = os.path.basename(os.path.dirname(os.path.dirname(clip))) + "_" + os.path.basename(clip)
r = pipeline.analyze_clip(
    clip, "pose_landmarker_heavy.task", cache=os.path.join("/tmp", tag + "_pose_s{stride}.npz")
)
if "error" in r:
    sys.exit(r["error"])
px, idx, ev = r["_px"], r["_idx"], r["events"]
t0 = time.time()
m, det = club.measure(clip, px, idx, ev, r["lefty"])
dt = time.time() - t0
print(
    json.dumps(
        {
            "lefty": r["lefty"],
            "plane": m,
            "secs": round(dt, 1),
            **{k: [f.get("angle") for f in det[k]["frames"]] for k in ("back", "down") if k in det},
        }
    )
)

cap = cv2.VideoCapture(clip)
tiles = []
ball = det.get("ball")


want = [det["address"]["f"]] if "address" in det else [int(idx[ev["address"]])]
want += [f["f"] for k in ("back", "down") for f in det.get(k, {}).get("frames", [])]
ims = club._grab(clip, want)


def tile(f, p0, u, L, txt):
    """One frame with the found shaft (red), its extended line (green) and the ball (yellow), labelled."""
    im = ims[f].astype(np.uint8).copy()
    if p0 is not None:
        p0, u = np.array(p0), np.array(u)
        cv2.line(im, tuple(map(int, p0 - u * 3000)), tuple(map(int, p0 + u * 3000)), (0, 255, 0), 1)
        cv2.line(im, tuple(map(int, p0 + u * 0.15 * L)), tuple(map(int, p0 + u * L)), (0, 0, 255), 3)
    if ball:
        cv2.circle(im, tuple(map(int, ball)), 8, (0, 255, 255), 2)
    cv2.putText(im, txt, (8, 34), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 3)
    s = 420 / im.shape[0]
    tiles.append(cv2.resize(im, None, fx=s, fy=s))


torso = club.torso_len(px, ev["address"])
if "address" in det:
    a = det["address"]
    tile(a["f"], a["p0"], a["u"], 1.5 * torso, f"{a['f']} address")
else:
    tile(int(idx[ev["address"]]), None, None, 0, det.get("why", ""))
for k in ("back", "down"):
    for f in det.get(k, {}).get("frames", []):
        tile(
            f["f"],
            f.get("p0"),
            f.get("u"),
            1.3 * torso,
            f"{f['f']} {k.upper() if f['f'] == det[k]['f'] else k} {f['angle']:+.0f}"
            if "angle" in f
            else f"{f['f']} {k} none",
        )
w = max(t.shape[1] for t in tiles)
tiles = [cv2.copyMakeBorder(t, 0, 0, 0, w - t.shape[1], cv2.BORDER_CONSTANT) for t in tiles]
while len(tiles) % 6:
    tiles.append(np.zeros_like(tiles[0]))
cv2.imwrite(out, np.vstack([np.hstack(tiles[i : i + 6]) for i in range(0, len(tiles), 6)]))
print("wrote", out)
