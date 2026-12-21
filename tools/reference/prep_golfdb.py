"""
Step 1a: build the reference clip set from GolfDB.
Filters to down-the-line + driver + slow-mo, downloads each YouTube video,
trims to the labeled swing, crops to the golfer's bounding box.

Usage:  python -m tools.reference.prep_golfdb golfdb/data/golfDB.mat data/
Output: data/clips/<id>.mp4  +  data/manifest.csv
"""

import csv
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

import cv2
import scipy.io

EVENT_NAMES = [
    "start",
    "address",
    "toe_up",
    "mid_backswing",
    "top",
    "mid_downswing",
    "impact",
    "mid_follow",
    "finish",
    "end",
]


def load_swings(mat_path):
    """GolfDB swings that are down-the-line, driver, and slow motion."""
    db = scipy.io.loadmat(mat_path, squeeze_me=True, struct_as_record=False)["golfDB"]
    return [r for r in db if r.view == "down-the-line" and r.club == "driver" and int(r.slow) == 1]


def download(yid, raw_dir):
    """Download a YouTube video with yt-dlp into raw_dir (H.264, 720p max), or reuse the copy there."""
    hits = list(raw_dir.glob(f"{yid}.*"))
    if hits:
        return hits[0]
    # prefer H.264 (OpenCV reads it everywhere); fall back to any video stream <=1080p
    cmd = [
        "yt-dlp",
        "--no-warnings",
        "-f",
        "bv*[vcodec^=avc1][height<=720]/bv*[height<=720]/b",
        "-o",
        str(raw_dir / f"{yid}.%(ext)s"),
        f"https://www.youtube.com/watch?v={yid}",
    ]
    r = subprocess.run(cmd, capture_output=True, text=True)
    hits = list(raw_dir.glob(f"{yid}.*"))
    if r.returncode != 0 or not hits:
        err = (r.stderr.strip().splitlines() or ["?"])[-1]
        print(f"    yt-dlp: {err[:200]}")
        return None
    return hits[0]


def scale_events(events, fps):
    """GolfDB labeled ~30 fps downloads. YouTube now often serves 60 fps, so the same
    moment sits at about twice the frame number: 30 fps frame n -> 60 fps frame 2n-1."""
    k = 2 if fps > 45 else 1
    return [int(e) * k - (k - 1) for e in events]


def trim_and_crop(src, dst, events, bbox):
    """Write the labelled swing (first to last event) cropped to GolfDB's golfer box."""
    cap = cv2.VideoCapture(str(src))
    fps = cap.get(cv2.CAP_PROP_FPS)
    W, H = cap.get(cv2.CAP_PROP_FRAME_WIDTH), cap.get(cv2.CAP_PROP_FRAME_HEIGHT)
    x, y, w, h = int(W * bbox[0]), int(H * bbox[1]), int(W * bbox[2]), int(H * bbox[3])
    events = scale_events(events, fps)
    first, last = events[0], events[-1]
    out = cv2.VideoWriter(str(dst), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))
    count, written = 0, 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        count += 1  # GolfDB frame numbers are 1-indexed
        if first <= count <= last:
            out.write(frame[y : y + h, x : x + w])
            written += 1
        if count > last:
            break
    cap.release()
    out.release()
    return fps, (int(W), int(H)), (w, h), written, last - first + 1, events


def contact_sheet(clip, rel, path):
    """Address | top | impact side by side, to eyeball that the labels line up."""
    cap = cv2.VideoCapture(str(clip))
    tiles = []
    for name in ("address", "top", "impact"):
        cap.set(cv2.CAP_PROP_POS_FRAMES, rel[name])
        ok, f = cap.read()
        if not ok:
            return
        f = cv2.resize(f, (int(f.shape[1] * 360 / f.shape[0]), 360))
        cv2.putText(f, name, (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 2)
        tiles.append(f)
    cv2.imwrite(str(path), cv2.hconcat(tiles))


def main(mat_path, out_root):
    """Download, trim and crop every usable GolfDB swing; writes clips/, sheets/ and manifest.csv."""
    out_root = Path(out_root)
    raw_dir, clip_dir = out_root / "raw", out_root / "clips"
    sheet_dir = out_root / "sheets"
    raw_dir.mkdir(parents=True, exist_ok=True)
    clip_dir.mkdir(exist_ok=True)
    sheet_dir.mkdir(exist_ok=True)
    swings = load_swings(mat_path)
    print(f"{len(swings)} swings, {len({s.youtube_id for s in swings})} videos")

    remaining = Counter(s.youtube_id for s in swings)  # swings still needing each video
    rows = []
    for i, s in enumerate(swings, 1):
        row = {"id": int(s.id), "player": s.player, "youtube_id": s.youtube_id, "status": ""}
        clip = clip_dir / f"{s.id}.mp4"
        remaining[s.youtube_id] -= 1
        if clip.exists() and (sheet_dir / f"{s.id}.jpg").exists():
            # already trimmed on an earlier run: no need for the full video
            cap = cv2.VideoCapture(str(clip))
            fps, n = cap.get(cv2.CAP_PROP_FPS), int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            wh = f"{int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))}x{int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))}"
            cap.release()
            ev = scale_events(s.events, fps)
            rel = [e - ev[0] for e in ev]
            row.update(
                fps=round(fps, 3),
                full_wh="",
                crop_wh=wh,
                n_frames=n,
                events=json.dumps(dict(zip(EVENT_NAMES, rel))),
                status="ok" if n == ev[-1] - ev[0] + 1 else f"short_{n}",
            )
            rows.append(row)
            print(f"[{i}/{len(swings)}] {s.id}: cached")
            continue
        src = download(s.youtube_id, raw_dir)
        if src is None:
            row["status"] = "download_failed"
        else:
            fps, full, crop, got, want, ev = trim_and_crop(src, clip_dir / f"{s.id}.mp4", s.events, s.bbox)
            rel = [e - ev[0] for e in ev]  # event frames inside the clip
            contact_sheet(clip_dir / f"{s.id}.mp4", dict(zip(EVENT_NAMES, rel)), sheet_dir / f"{s.id}.jpg")
            row.update(
                fps=round(fps, 3),
                full_wh=f"{full[0]}x{full[1]}",
                crop_wh=f"{crop[0]}x{crop[1]}",
                n_frames=got,
                events=json.dumps(dict(zip(EVENT_NAMES, rel))),
                status="ok" if got == want else f"short_{got}_of_{want}",
            )
        rows.append(row)
        print(f"[{i}/{len(swings)}] {s.id} {s.player}: {row['status']}")
        if src is not None and remaining[s.youtube_id] == 0:
            src.unlink()  # full video no longer needed: free the disk space

    fields = ["id", "player", "youtube_id", "status", "fps", "full_wh", "crop_wh", "n_frames", "events"]
    with open(out_root / "manifest.csv", "w", newline="") as f:
        wr = csv.DictWriter(f, fieldnames=fields)
        wr.writeheader()
        wr.writerows(rows)
    ok = sum(r["status"] == "ok" for r in rows)
    print(f"done: {ok}/{len(rows)} usable")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
