"""Analyze one recorded session (see the capture protocol).

  sessions/2026-11-05_driver/
      clips/      phone clips in recording order: clap clip, framing check, then swings
      gspro.csv   optional GSPro Practice Range export (one row per swing)

  python analyze.py sessions/2026-11-05_driver [--no-clap] [--no-framing] [--distance 3.5]

Writes, for the app: results/<clip>.json and images/<clip>_<phase>.jpg per swing, and
session.json for the whole session (median of all swings, practice plan, R50 data, change vs
last session). Also writes standalone HTML reports (report.html, reports/<clip>.html).
"""

import argparse
import csv
import datetime
import glob
import json
import os
import re
from concurrent.futures import ProcessPoolExecutor, as_completed

import numpy as np

import report
from swing import data, pipeline, scoring, style, world
from swing import plan as planner
from swing.filelock import locked
from swing.metrics import compute as compute_metrics  # noqa: F401  (kept for reference)
from swing.progress import natural
from swing.video import VIDEO_EXT

R50_KEYS = ("club path", "face", "club speed", "ball speed", "attack", "launch", "spin", "carry")


def read_gspro(path):
    """GSPro's CSV layout isn't documented. Find the header row, then keep rows that have numbers."""
    if not os.path.exists(path):
        return None
    rows = list(csv.reader(open(path, encoding="utf-8-sig", errors="replace")))
    hi = next((i for i, r in enumerate(rows) if sum(bool(re.search(r"[a-zA-Z]", c)) for c in r) >= 4), None)
    if hi is None:
        return None
    header = [c.strip() for c in rows[hi]]
    shots = []
    for r in rows[hi + 1 :]:
        nums = sum(bool(re.fullmatch(r"-?\d+(\.\d+)?", c.strip())) for c in r)
        if nums >= 3:
            shots.append(dict(zip(header, [c.strip() for c in r])))
    cols = [h for h in header if any(k in h.lower() for k in R50_KEYS)]
    return {"header": header, "columns": cols, "shots": shots}


def representative(results, med, ranges):
    """Swing closest to the session median across all metrics (in band widths)."""

    def dist(r):
        """How far one swing is from the median: summed over metrics, in pro band widths."""
        return sum(
            abs(r["metrics"][k] - med[k]) / max(ranges[k]["p85"] - ranges[k]["p15"], 1e-9)
            for k in med
            if k in r["metrics"]
        )

    return min(results, key=dist)


def analyze_one(k, clip, sdir, a, offset, R):
    """One swing, start to finish: pose, phases, metrics, 3D, photos and its own files. Returns the result
    (with "error" when the swing can't be measured). Runs in its own process when there are several."""
    name = os.path.basename(sdir)
    base = os.path.splitext(os.path.basename(clip))[0]
    try:
        r = pipeline.analyze_clip(
            clip,
            a.model,
            offset,
            a.distance,
            a.stride,
            cache=os.path.join(sdir, "results", f"{base}_pose_s{{stride}}{'_fast' if a.fast else ''}.npz"),
            fast=a.fast,
        )
    except Exception as ex:  # unreadable clip: skip it, keep the session going
        if isinstance(ex, FileNotFoundError) and "landmarker" in str(ex):
            raise SystemExit(
                "pose model missing: download pose_landmarker_heavy.task (see tools/reference/run_step1.sh)"
            ) from None
        r = {"clip": clip, "error": "couldn't read this clip"}
    r["swing_no"] = k
    r["clip_base"] = base
    r["club"] = a.club
    if "error" in r:
        return r
    if not a.no_3d:  # 3D stick figure + the pros who swing like you; optional, never fatal
        try:
            doc = world.export(clip, r, r["_px"], a.model)
            if doc:
                json.dump(
                    doc,
                    open(os.path.join(sdir, "results", f"{base}_3d.json"), "w"),
                    separators=(",", ":"),
                )
                r["match"] = style.match(doc)
                if r["match"]:  # score against the tour ranges re-centred on those pros
                    r["score"] = scoring.score(r["metrics"], style.shifted(R, r["match"]))
                    print(f"  swings like: {', '.join(p['player'] for p in r['match']['pros'])}")
        except Exception as ex:
            print(f"  3D skipped: {ex}")
    imgs, r["images"], r["keypoints"], r["crops"] = {}, {}, {}, {}
    for ph, _, fk in report.PHASES:
        jpg, kp, imgs[ph], box = pipeline.frame_assets(clip, r["event_frames"][fk], r["_px"][r["events"][fk]])
        if jpg:
            fn = f"{base}_{ph}.jpg"
            r["images"][ph] = fn
            r["keypoints"][ph] = kp
            r["crops"][ph] = box
            open(os.path.join(sdir, "images", fn), "wb").write(jpg)
    # the two swing-plane checkpoints (hands at hip height going back / coming down), for the plane overlay
    for way in ("back", "down"):
        pk = (r.get("plane") or {}).get(way)
        if pk:
            j = int(np.argmin(np.abs(np.asarray(r["_idx"]) - pk["f"])))
            jpg, kp, _img, box = pipeline.frame_assets(clip, pk["f"], r["_px"][j])
            if jpg:
                fn = f"{base}_plane_{way}.jpg"
                ph = f"plane_{way}"
                r["images"][ph] = fn
                r["keypoints"][ph] = kp
                r["crops"][ph] = box
                open(os.path.join(sdir, "images", fn), "wb").write(jpg)
    # joint each measurement is about, in THIS clip's landmark numbering (lefties are mirrored)
    swap = {a: b for a, b in data.SWAP} | {b: a for a, b in data.SWAP}
    r["joints"] = {k: (swap.get(j, j) if r["lefty"] else j) for k, j in planner.JOINT.items()}
    open(os.path.join(sdir, "reports", f"{base}.html"), "w").write(
        report.render(
            f"Swing {k}",
            f"{name} · {base} · impact from {r['impact_source']}",
            r["score"],
            R,
            imgs,
            plan=planner.build_plan(r["score"]),
        )
    )
    r["_images"] = imgs
    r["plan"] = planner.build_plan(r["score"])
    json.dump(
        {x: v for x, v in r.items() if not x.startswith("_")},
        open(os.path.join(sdir, "results", f"{base}.json"), "w"),
        indent=2,
    )
    return r


def analyze_all(clips, sdir, a, offset, R):
    """Every swing, in filming order. The pose model uses one processor core, so --jobs swings run at the
    same time. Prints "[done/total]" as each one finishes: the app reads it for its progress bar."""
    args = [(k, clip, sdir, a, offset, R) for k, clip in enumerate(clips, 1)]
    results = []

    def finished(r):
        """Keep a result and report progress."""
        results.append(r)
        fix = (r.get("score") or {}).get("fix_first")
        what = r.get("error") or (
            f"urgency {r['score']['overall']}, fix first {fix['label'] if fix else '-'} "
            f"(impact from {r['impact_source']})"
        )
        print(f"[{len(results)}/{len(clips)}] {r['clip_base']}: {what}", flush=True)

    print(f"[0/{len(clips)}] reading", flush=True)
    jobs = min(len(clips), max(1, a.jobs))
    if jobs <= 1:
        for x in args:
            finished(analyze_one(*x))
    else:
        with ProcessPoolExecutor(jobs) as pool:
            for f in as_completed([pool.submit(analyze_one, *x) for x in args]):
                finished(f.result())
    return sorted(results, key=lambda r: r["swing_no"])


def main():
    """Analyze every clip in <session>/clips: pose, phases, metrics and photos per swing, then the
    session median, its score, the most typical swing and the practice plan. Writes session.json,
    results/<clip>.json and images/, and adds the session to history.json."""
    ap = argparse.ArgumentParser()
    ap.add_argument("session")
    ap.add_argument("--no-clap", action="store_true")
    ap.add_argument("--no-framing", action="store_true")
    ap.add_argument("--distance", type=float, default=3.5)
    ap.add_argument("--club", default="driver", help="what the swings were hit with (range.CLUBS)")
    ap.add_argument("--no-3d", action="store_true", help="skip the 3D stick figure")
    ap.add_argument("--jobs", type=int, default=2, help="swings analyzed at the same time (default 2)")
    ap.add_argument(
        "--fast", action="store_true", help="find impact by sound, run pose only around it (range sessions)"
    )
    ap.add_argument("--stride", type=int, default=None, help="default: automatic, ~120 frames/s")
    ap.add_argument("--model", default=pipeline.DEFAULT_MODEL)
    a = ap.parse_args()
    sdir = a.session.rstrip("/")
    name = os.path.basename(sdir)
    clips = sorted(
        [f for f in glob.glob(os.path.join(sdir, "clips", "*")) if f.lower().endswith(VIDEO_EXT)],
        key=lambda f: natural(os.path.basename(f)),
    )
    if not clips:
        raise SystemExit("no videos to read")
    offset, notes = 0.0, []
    if not a.no_clap:
        clap, clips = clips[0], clips[1:]
        offset = pipeline.calibrate_clap(clap, a.model, a.distance)
        print(f"clap clip {os.path.basename(clap)}: A/V offset {offset} ms")
        if offset is None:
            offset = 0.0
            notes.append("Clap calibration failed (no clear clap sound); impact timing not offset-corrected.")
        elif abs(offset) > 120:
            notes.append(f"Clap offset {offset} ms looks wrong (>120 ms); ignored.")
            offset = 0.0
    if not a.no_framing:
        print(f"framing clip {os.path.basename(clips[0])}: skipped")
        clips = clips[1:]

    for sub in ("results", "reports", "images"):
        os.makedirs(os.path.join(sdir, sub), exist_ok=True)
    R = scoring.load_ranges()
    results = analyze_all(clips, sdir, a, offset, R)

    ok = [r for r in results if "error" not in r]
    if not ok:
        raise SystemExit("no swings analyzed: " + "; ".join(sorted({r["error"] for r in results})))
    # one swing is noisy; the session median is what the plan should be built on
    keys = sorted({k for r in ok for k in r["metrics"]})  # club metrics can be missing on a swing
    med = {k: float(np.median([r["metrics"][k] for r in ok if k in r["metrics"]])) for k in keys}
    rep = representative(ok, med, R)
    match = rep.get("match")  # the most typical swing decides who you swing like
    sc = scoring.score(med, style.shifted(R, match))
    notes.append(
        f"Session median of {len(ok)} swings. Pictures from swing {rep['swing_no']}, the most typical one. "
        f"Impact from sound on {sum(r['impact_source'] == 'audio' for r in ok)} of {len(ok)} swings."
    )

    # R50 pairing by order
    g = read_gspro(os.path.join(sdir, "gspro.csv"))
    r50 = None
    if g:
        warn = None
        if len(g["shots"]) != len(results):
            warn = (
                f"{len(results)} swing clips but {len(g['shots'])} GSPro shots: pairing by order is unreliable "
                f"for this session. Check notes.txt for skipped or misread shots."
            )
        r50 = {
            "columns": g["columns"] or g["header"][:8],
            "warning": warn,
            "rows": [
                {
                    "swing": str(r["swing_no"]),
                    "urgency": r["score"]["overall"] if "error" not in r else 0,
                    "data": g["shots"][i] if i < len(g["shots"]) else {},
                }
                for i, r in enumerate(results)
            ],
        }
        if not g["columns"]:
            notes.append(
                "GSPro CSV had no club path / face columns: check whether club data was enabled on the R50."
            )

    # progress vs last session
    hist_path = os.path.join(os.path.dirname(sdir), "history.json")
    demo = os.path.exists(os.path.join(sdir, "demo"))  # one of the app's demo swings (routes/uploads.py)
    row = {
        "session": name,
        "analyzed": datetime.datetime.now().isoformat(timespec="minutes"),
        "swings": len(ok),
        "club": a.club,
        "overall": sc["overall"],
        "phases": sc["phases"],
        "urgency": {m["key"]: m["urgency"] for m in sc["metrics"]},
        "median": med,
        "match": match,
        **({"demo": True} if demo else {}),
    }
    with locked(hist_path):  # another analysis may be finishing too
        hist = json.load(open(hist_path)) if os.path.exists(hist_path) else []
        hist = [h for h in hist if h["session"] != name] + [row]
        hist.sort(key=lambda h: natural(h["session"]))
        with open(hist_path, "w") as f:
            json.dump(hist, f, indent=2)
    before = [h for h in hist if natural(h["session"]) < natural(name) and not h.get("demo")]
    prev = before[-1]["urgency"] if before else None
    if before:
        notes.append(f"Grey numbers compare with {before[-1]['session']}.")

    session = {
        "name": name,
        "analyzed": datetime.datetime.now().isoformat(timespec="minutes"),
        "swing_count": len(ok),
        "club": a.club,
        "score": sc,
        "plan": planner.build_plan(sc),
        "r50": r50,
        "notes": notes,
        "match": match,
        "representative": rep["clip_base"],
        "images": rep["images"],
        "keypoints": rep["keypoints"],
        "crops": rep.get("crops"),
        "plane": rep.get("plane"),
        "joints": rep["joints"],
        "headline": planner.headline(sc["fix_first"]) if sc["fix_first"] else None,
        "previous": {"session": before[-1]["session"], "urgency": prev} if before else None,
        "swings": [
            {
                "swing_no": r["swing_no"],
                "clip": r.get("clip_base", os.path.splitext(os.path.basename(r["clip"]))[0]),
                "error": r.get("error"),
                "overall": r["score"]["overall"] if "score" in r else None,
                "phases": r["score"]["phases"] if "score" in r else None,
                "fix_first": r["score"]["fix_first"]["label"]
                if "score" in r and r["score"]["fix_first"]
                else None,
                "headline": planner.headline(r["score"]["fix_first"])
                if "score" in r and r["score"]["fix_first"]
                else None,
                "impact_source": r.get("impact_source"),
            }
            for r in results
        ],
    }
    json.dump(session, open(os.path.join(sdir, "session.json"), "w"), indent=2)

    out = os.path.join(sdir, "report.html")
    open(out, "w").write(
        report.render(
            "Session report",
            f"{name} · {len(ok)} swings · down-the-line",
            sc,
            style.shifted(R, match),
            rep["_images"],
            plan=planner.build_plan(sc),
            prev=prev,
            r50=r50,
            notes=notes,
        )
    )
    print("wrote", out)


if __name__ == "__main__":
    main()
