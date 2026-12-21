"""End-to-end test: real swings through the real server, the way the phone app drives it.

Starts its own server on port 5099 with an empty, temporary sessions folder (your sessions/ is
never touched), then:
  A. fresh install: every screen's endpoint answers with nothing analyzed yet
  B. swings: each clip goes through POST /api/range -> analysis -> plan, and is checked
  C. buckets, "Practice this" for every fault, two-swing sessions
  D. a whole range session: blocks, feel, Swing check (Not yet, then a pass attempt), finish
  E. bad input: broken check clip, bad block numbers, bad feel values

    python tests/make_clips.py         # once
    python tests/e2e.py                # ~15 min; writes tests/out/report.json and report.md
    python tests/e2e.py --quick        # Troy's swing + 2 pros only
"""

import argparse
import concurrent.futures as cf
import csv
import json
import os
import random
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLIPS = os.path.join(ROOT, "tests", ".clips")
OUT = os.path.join(ROOT, "tests", "out")
TROY = os.path.join(ROOT, "sessions", "2026-11-21_3d", "clips", "troygolf.mp4")
PORT = 5099
BASE = f"http://127.0.0.1:{PORT}"
sys.path.insert(0, ROOT)
from swing import practice as P  # noqa: E402
from swing.phases import GOLFDB_IMPACT_OFFSET  # noqa: E402

MANIFEST = {int(r["id"]): r for r in csv.DictReader(open(os.path.join(ROOT, "data", "manifest.csv")))}


# (name, path, what should happen). expect: "ok" = a plan is built; "fail" = a friendly failure.
def scenarios(quick):
    """The swing clips to run: (name, path, what it tests, expected 'ok' or 'fail'). quick = 3 clips."""
    c = lambda n: os.path.join(CLIPS, n)
    pro = lambda i: (
        f"pro_{i}",
        os.path.join(ROOT, "data", "clips", f"{i}.mp4"),
        "ok",
        f"{MANIFEST[i]['player'].title()}, {round(float(MANIFEST[i]['fps']))} fps, no sound",
        i,
    )
    s = [("troy", TROY, "ok", "Troy's swing (iPhone portrait, 120 fps, sound)", None), pro(1), pro(3)]
    if quick:
        return s
    return s + [
        ("troy_mirror", c("troy_mirror.mp4"), "ok", "left-handed (mirrored)", None),
        ("troy_mute", c("troy_mute.mp4"), "ok", "no sound", None),
        ("troy_hevc", c("troy_hevc.mov"), "ok", "iPhone HEVC .mov", None),
        ("troy_portrait", c("troy_portrait.mp4"), "ok", "stored rotated the other way", None),
        ("troy_240p", c("troy_240p.mp4"), "ok", "low resolution (240p)", None),
        ("troy_30fps", c("troy_30fps.mp4"), "ok", "30 fps", None),
        ("troy_cutstart", c("troy_cutstart.mp4"), "fail", "starts mid-backswing (no setup)", None),
        ("troy_cutend", c("troy_cutend.mp4"), "fail", "stops right at impact", None),
        ("troy_longwait", c("troy_longwait.mp4"), "ok", "20 s standing still before the swing", None),
        ("troy_double", c("troy_double.mp4"), "ok", "two swings in one clip", None),
        ("nobody", c("nobody.mp4"), "fail", "nobody in frame", None),
        ("broken", c("broken.mov"), "fail", "not a video", None),
        pro(133),
        pro(7),
        pro(242),
        pro(113),
    ]


# ---------------------------------------------------------------- http
def req(method, path, body=None, files=None, form=None, expect=200):
    """One HTTP request to the test server. Returns (status code, parsed body)."""
    data, headers = None, {}
    if files is not None:
        bnd = uuid.uuid4().hex
        parts = []
        for k, v in (form or {}).items():
            parts.append(f'--{bnd}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
        for k, p in files:
            parts.append(
                f'--{bnd}\r\nContent-Disposition: form-data; name="{k}"; filename="{os.path.basename(p)}"\r\n'
                f'Content-Type: application/octet-stream\r\n\r\n'.encode()
                + open(p, "rb").read()
                + b"\r\n"
            )
        data = b"".join(parts) + f"--{bnd}--\r\n".encode()
        headers["Content-Type"] = f"multipart/form-data; boundary={bnd}"
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    r = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(r, timeout=120) as resp:
            code, raw = resp.status, resp.read()
    except urllib.error.HTTPError as e:
        code, raw = e.code, e.read()
    try:
        out = json.loads(raw)
    except ValueError:
        out = raw[:200]
    if expect is not None and code != expect:
        raise AssertionError(f"{method} {path} -> {code} (wanted {expect}): {out}")
    return code, out


def get(path, **k):
    """GET a path and return the body."""
    return req("GET", path, **k)[1]


def post(path, body=None, **k):
    """POST JSON and return the body."""
    return req("POST", path, body, **k)[1]


# ---------------------------------------------------------------- checks
class Log:
    def __init__(self):
        """Start an empty list of check results."""
        self.rows = []

    def check(self, area, name, ok, detail=""):
        """Record one pass/fail check and print it."""
        self.rows.append({"area": area, "name": name, "ok": bool(ok), "detail": str(detail)})
        print(
            f"  {'PASS' if ok else 'FAIL'}  {area}: {name}" + (f"  ({detail})" if detail and not ok else ""),
            flush=True,
        )
        return ok

    def note(self, area, name, detail):
        """Record something worth reading that isn't a pass or fail."""
        self.rows.append({"area": area, "name": name, "ok": None, "detail": str(detail)})
        print(f"  NOTE  {area}: {name}  {detail}", flush=True)


def check_plan(log, area, st, bucket_n):
    """Check a built range plan: the blocks use the whole bucket, every block has balls, exactly
    one Swing check (none without a focus), drills have steps and a cue, and a summary exists."""
    plan = st.get("plan")
    if not log.check(area, "plan built", plan and plan.get("blocks"), st.get("error") or st):
        return False
    blocks = plan["blocks"]
    log.check(
        area,
        "blocks add up to the bucket",
        sum(b["balls"] for b in blocks) == bucket_n,
        f"{sum(b['balls'] for b in blocks)} vs {bucket_n}",
    )
    log.check(
        area,
        "every block has balls (Hold counts holds)",
        all(b["balls"] >= 1 or b["kind"] == "hold" for b in blocks),
        [(b["kind"], b["balls"]) for b in blocks],
    )
    f = plan.get("focus")
    if f:
        if f["urgency"] >= 4:
            log.check(
                area,
                "focus has coach copy",
                f.get("coach") and f.get("goal_short") and f.get("check_lines"),
                {k: f.get(k) for k in ("coach", "goal_short")},
            )
        else:  # "Practice this" on a fault that's already in range
            log.check(
                area,
                "in-range focus: warning + a title",
                f.get("warning") and (f.get("pro_line") or f.get("label")),
                f.get("warning"),
            )
        log.check(
            area,
            "exactly one Swing check block",
            sum(b["kind"] == "check" for b in blocks) == 1,
            [b["kind"] for b in blocks],
        )
        drills = [d for b in blocks for d in b["steps"] if d.get("id")]
        log.check(
            area,
            "drills have steps and a cue",
            all((d.get("short_steps") or d.get("steps") or d.get("setup")) and d.get("cue") for d in drills),
            [d["id"] for d in drills if not d.get("cue")],
        )
    else:
        log.check(
            area,
            "no-focus plan has no Swing check",
            not any(b["kind"] == "check" for b in blocks),
            [b["kind"] for b in blocks],
        )
    sm = st.get("summary") or {}
    log.check(area, "summary present", "blocks" in sm and len(sm["blocks"]) == len(blocks))
    return True


def wait_range(name, timeout=420):
    """Poll a range session until its analysis finishes or fails (or the timeout passes)."""
    t0 = time.time()
    while time.time() - t0 < timeout:
        st = get(f"/api/range/{name}")
        if not st.get("analyzing") or st.get("failed"):
            return st, time.time() - t0
        time.sleep(2)
    return {"timeout": True}, time.time() - t0


def run_swing(sc, bucket):
    """One clip: upload, analyze, plan. Returns a result row (checks are made by the caller)."""
    name, path, expect, what, pro_id = sc
    _, r = req("POST", "/api/range", files=[("clips", path)], form={"bucket": str(bucket)})
    st, secs = wait_range(r["name"])
    row = {
        "scenario": name,
        "what": what,
        "expect": expect,
        "session": r["name"],
        "secs": round(secs),
        "failed": bool(st.get("failed") or st.get("timeout")),
        "error": st.get("error"),
        "state": st,
    }
    res_dir = os.path.join(SESS, r["name"], "results")
    if os.path.isdir(res_dir) and any(f.endswith(".json") for f in os.listdir(res_dir)):
        res = json.load(
            open(os.path.join(res_dir, sorted(f for f in os.listdir(res_dir) if f.endswith(".json"))[0]))
        )
        row.update(
            {
                "lefty": res.get("lefty"),
                "impact_source": res.get("impact_source"),
                "fps": res.get("fps"),
                "overall": (res.get("score") or {}).get("overall"),
                "result_error": res.get("error"),
                "fix_first": ((res.get("score") or {}).get("fix_first") or {}).get("label"),
                "event_frames": res.get("event_frames"),
                "metrics": res.get("metrics"),
            }
        )
        if pro_id:
            truth = json.loads(MANIFEST[pro_id]["events"])
            got = res.get("event_frames") or {}
            fps = float(MANIFEST[pro_id]["fps"])
            row["phase_err_ms"] = {
                k: round((got[k] - truth[k]) * 1000 / fps)
                for k in ("address", "top", "impact")
                if k in got and k in truth
            }
            # Without sound the app takes impact at the hands' low point. GolfDB labels club-ball contact,
            # which in its slow-motion TV video comes GOLFDB_IMPACT_OFFSET frames later
            # (see tools/reference/eval_phases.py).
            if "impact" in got and "impact" in truth:
                off = GOLFDB_IMPACT_OFFSET if res.get("impact_source") == "pose" else 0
                row["impact_err_frames"] = got["impact"] + off - truth["impact"]
    return row


# ---------------------------------------------------------------- main
def main():
    """Start a test server on an empty sessions folder, run every part (A-E), write the report."""
    global SESS
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--keep", action="store_true")
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    if not os.path.isdir(CLIPS):
        sys.exit("Run python tests/make_clips.py first")
    os.makedirs(OUT, exist_ok=True)
    SESS = tempfile.mkdtemp(prefix="swing-e2e-")
    env = {**os.environ, "SWING_SESSIONS": SESS, "PORT": str(PORT), "HTTPS_PORT": str(PORT + 400)}
    srv = subprocess.Popen(
        [sys.executable, "server.py"],
        cwd=ROOT,
        env=env,
        stdout=open(os.path.join(OUT, "server.log"), "w"),
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    log, rows = Log(), []
    try:
        for _ in range(60):
            try:
                get("/api/overview")
                break
            except Exception:
                time.sleep(0.5)
        print(f"Test server on {BASE}, sessions in {SESS}")

        # A. fresh install
        print("\nA. Fresh install")
        ov = get("/api/overview")
        log.check(
            "fresh", "overview: no sessions", not ov.get("latest") and not ov.get("history"), ov.get("latest")
        )
        log.check("fresh", "history empty", get("/api/history")["sessions"] == [])
        log.check("fresh", "no current range session", get("/api/range")["current"] is None)
        log.check("fresh", "drills library loads", len(get("/api/drills")["families"]) == len(P.FAMILIES))
        log.check("fresh", "no earlier swings", get("/api/swings")["swings"] == [])
        code, body = req("POST", "/api/range/practice", {"family": "head", "bucket": "medium"}, expect=None)
        log.check(
            "fresh",
            "Practice this with no swings: friendly 400",
            code == 400 and "Analyze a swing" in str(body),
            body,
        )
        code, _ = req("POST", "/api/range/from-swings", {"swings": [], "bucket": 35}, expect=None)
        log.check("fresh", "earlier swings with none picked: 400", code == 400)

        # B. swings
        print("\nB. Swings")
        with cf.ThreadPoolExecutor(a.workers) as ex:
            futs = {ex.submit(run_swing, sc, 35): sc for sc in scenarios(a.quick)}
            for fu in cf.as_completed(futs):
                sc = futs[fu]
                try:
                    row = fu.result()
                except Exception as e:
                    row = {"scenario": sc[0], "what": sc[3], "expect": sc[2], "crash": repr(e)}
                rows.append(row)
                area = f"swing:{sc[0]}"
                print(
                    f"\n {sc[0]} ({sc[3]}): {row.get('secs')} s, overall {row.get('overall')}, "
                    f"fix first {row.get('fix_first')}, impact by {row.get('impact_source')}, "
                    f"lefty {row.get('lefty')}, phase error ms {row.get('phase_err_ms')}"
                )
                if "crash" in row:
                    log.check(area, "no crash", False, row["crash"])
                    continue
                if sc[2] == "fail":
                    log.check(
                        area,
                        "fails with a message",
                        row["failed"] and row.get("error"),
                        row.get("error") or "built a plan",
                    )
                    log.check(
                        area,
                        "message is plain words (no traceback)",
                        row.get("error")
                        and "Traceback" not in row["error"]
                        and "Error" not in row["error"][:40],
                        row.get("error"),
                    )
                    continue
                if sc[2] == "fail?":
                    log.note(
                        area,
                        "outcome",
                        "failed: " + str(row.get("error"))
                        if row["failed"]
                        else f"plan built, overall {row.get('overall')}",
                    )
                    if row["failed"]:
                        continue
                if not log.check(area, "analysis finished", not row["failed"], row.get("error")):
                    continue
                check_plan(log, area, row["state"], 35)
                if row.get("phase_err_ms"):
                    e = row["phase_err_ms"]
                    # Frames, like tools/reference/eval_phases.py:
                    # milliseconds of slow-motion TV video aren't real time.
                    log.check(
                        area,
                        "impact within 10 frames of the label",
                        abs(row.get("impact_err_frames", 999)) <= 10,
                        f"{row.get('impact_err_frames')} frames",
                    )
                    log.check(area, "top within 150 ms of the label", abs(e.get("top", 999)) <= 150, e)

        by = {r["scenario"]: r for r in rows}
        base = by.get("troy", {})
        print("\nB2. Same swing, different file: metrics should match Troy's")
        for k in (
            "troy_mirror",
            "troy_mute",
            "troy_hevc",
            "troy_portrait",
            "troy_240p",
            "troy_30fps",
            "troy_longwait",
            "troy_double",
        ):
            r = by.get(k)
            if not r or not r.get("metrics") or not base.get("metrics"):
                continue
            diffs = {
                m: round(r["metrics"][m] - base["metrics"][m], 2)
                for m in base["metrics"]
                if m in r["metrics"] and base["metrics"][m] is not None and r["metrics"][m] is not None
            }
            worst = max(diffs.items(), key=lambda kv: abs(kv[1]))
            log.note(
                f"swing:{k}",
                "metric drift vs original",
                f"largest {worst[0]} {worst[1]:+}; overall {r.get('overall')} vs {base.get('overall')}; "
                f"fix first {r.get('fix_first')} vs {base.get('fix_first')}",
            )
            if k == "troy_mirror":
                log.check(f"swing:{k}", "detected as left-handed", r.get("lefty") is True, r.get("lefty"))
            log.check(
                f"swing:{k}",
                "same fix-first as the original",
                r.get("fix_first") == base.get("fix_first"),
                f"{r.get('fix_first')} vs {base.get('fix_first')}",
            )

        troy_sess = base.get("session")
        pro_sess = next(
            (r["session"] for r in rows if r["scenario"].startswith("pro_") and not r.get("failed")), None
        )
        if not troy_sess:
            raise SystemExit("Troy's swing failed; skipping the flow tests")

        # C. buckets, Practice this, two-swing sessions
        print("\nC. Buckets, Practice this, two swings")
        pick = [{"session": troy_sess, "clip": get(f"/api/sessions/{troy_sess}")["swings"][0]["clip"]}]
        for b, n in (
            ("small", 35),
            ("medium", 70),
            ("large", 100),
            (10, 10),
            (11, 11),
            (200, 200),
            ("150", 150),
            (47, 47),
        ):
            nm = post("/api/range/from-swings", {"swings": pick, "bucket": b})["name"]
            check_plan(log, f"bucket {b}", get(f"/api/range/{nm}"), n)
        for b in (9, 201, 0, -5, "abc", "", None, "10.5"):
            code, body = req("POST", "/api/range/from-swings", {"swings": pick, "bucket": b}, expect=None)
            log.check(f"bucket {b!r}", "rejected with 400", code == 400, f"{code} {body}")
        for fam in [f["key"] for f in get("/api/drills")["families"]]:
            nm = post("/api/range/practice", {"family": fam, "bucket": "small"})["name"]
            st = get(f"/api/range/{nm}")
            if check_plan(log, f"practice {fam}", st, 35):
                log.check(
                    f"practice {fam}",
                    "focus is the picked fault",
                    (st["plan"].get("focus") or {}).get("family") == fam,
                    (st["plan"].get("focus") or {}).get("family"),
                )
        code, body = req("POST", "/api/range/practice", {"family": "nope", "bucket": "small"}, expect=None)
        log.check("practice", "unknown fault: 400", code == 400, body)
        if pro_sess:
            pro_pick = [{"session": pro_sess, "clip": get(f"/api/sessions/{pro_sess}")["swings"][0]["clip"]}]
            nm = post("/api/range/from-swings", {"swings": pick + pro_pick, "bucket": 70})["name"]
            st = get(f"/api/range/{nm}")
            if check_plan(log, "two swings that disagree", st, 70):
                f = st["plan"].get("focus")
                log.note(
                    "two swings that disagree",
                    "focus + warning",
                    f"{f and f['label']} {f and f.get('urgency')}; warning: {f and f.get('warning')}",
                )
            nm = post("/api/range/from-swings", {"swings": pick + pick, "bucket": 70})["name"]
            st = get(f"/api/range/{nm}")
            if check_plan(log, "same swing twice", st, 70):
                f = st["plan"].get("focus")
                log.check(
                    "same swing twice",
                    "no thin-evidence warning",
                    f and not f.get("warning"),
                    f and f.get("warning"),
                )
        code, _ = req(
            "POST",
            "/api/range/from-swings",
            {"swings": [{"session": troy_sess, "clip": "nope"}], "bucket": 35},
            expect=None,
        )
        log.check("earlier swings", "missing swing: 404", code == 404)

        # D. a whole range session
        print("\nD. Whole range session")
        nm = post("/api/range/from-swings", {"swings": pick, "bucket": 35})["name"]
        st = get(f"/api/range/{nm}")
        blocks = st["plan"]["blocks"]
        post(f"/api/range/{nm}/progress", {"block": 0, "start": True})
        log.check("session", "start time saved", get(f"/api/range/{nm}").get("started"))
        rnd = random.Random(1)
        ci = next((i for i, b in enumerate(blocks) if b["kind"] == "check"), None)
        for i in range(ci if ci is not None else len(blocks)):
            post(f"/api/range/{nm}/progress", {"block": i, "done": True, "feel": rnd.randint(1, 10)})
        if ci is not None:
            # Not yet: the same swing as the check swing
            req("POST", f"/api/range/{nm}/check", files=[("clip", TROY)])
            t0 = time.time()
            while time.time() - t0 < 300:
                c = get(f"/api/range/{nm}/check")
                if c.get("finished") or c.get("failed"):
                    break
                time.sleep(2)
            log.note("session", "check took", f"{round(time.time() - t0)} s")
            if log.check("session", "Swing check finished", c.get("finished"), c):
                chk = c["check"]
                log.check(
                    "session",
                    "check has start and now scores",
                    chk.get("start_urgency") and chk.get("urgency"),
                    chk,
                )
                log.check(
                    "session",
                    "check visual for the result photo",
                    (chk.get("visual") or {}).get("images"),
                    list((chk.get("visual") or {}).keys()),
                )
                log.note(
                    "session",
                    "same swing as check",
                    f"{chk['start_urgency']} -> {chk['urgency']}, passed {chk['passed']}",
                )
                st2 = get(f"/api/range/{nm}")
                log.check(
                    "session",
                    "plan and progress still line up",
                    len(st2["plan"]["blocks"]) == len(st2["progress"]),
                )
                if not chk["passed"]:
                    log.check(
                        "session",
                        "Not yet adds feel work",
                        len(st2["plan"]["blocks"]) >= len(blocks),
                        f"{len(blocks)} -> {len(st2['plan']['blocks'])}",
                    )
                log.check(
                    "session",
                    "blocks still add up to the bucket",
                    sum(b["balls"] for b in st2["plan"]["blocks"]) == 35,
                    sum(b["balls"] for b in st2["plan"]["blocks"]),
                )
                get(f"/api/range/{nm}/check")
                log.check(
                    "session",
                    "re-reading the check doesn't apply it twice",
                    len(get(f"/api/range/{nm}")["plan"]["blocks"]) == len(st2["plan"]["blocks"]),
                )
            post(f"/api/range/{nm}/progress", {"block": ci, "done": True})
            st2 = get(f"/api/range/{nm}")
            for i, p in enumerate(st2["progress"]):
                if not p["done"]:
                    post(f"/api/range/{nm}/progress", {"block": i, "done": True})
        fin = post(f"/api/range/{nm}/finish")
        log.check("session", "finished", fin.get("finished"))
        log.check(
            "session", "every ball counted", fin["summary"]["balls_used"] == 35, fin["summary"]["balls_used"]
        )
        log.check("session", "next level in summary", fin["summary"].get("next_level"), fin["summary"])
        log.check(
            "session",
            "feel saved as 1-10",
            all(b["feel"] is None or 1 <= b["feel"] <= 10 for b in fin["summary"]["blocks"]),
        )
        cur = get("/api/range")
        log.check("session", "current range shows finished", cur["current"] == nm and cur["finished"], cur)
        hist = get("/api/history")["sessions"]
        log.check(
            "session",
            "history lists the session",
            any(h["session"] == nm for h in hist),
            [h["session"] for h in hist][:5],
        )
        fin2 = req("POST", f"/api/range/{nm}/finish", expect=None)
        log.check("session", "finishing twice is harmless", fin2[0] == 200, fin2)

        # Swing check with a tour swing: should usually pass (different person though)
        if ci is not None and pro_sess:
            nm2 = post("/api/range/from-swings", {"swings": pick, "bucket": 35})["name"]
            req(
                "POST",
                f"/api/range/{nm2}/check",
                files=[("clip", os.path.join(ROOT, "data", "clips", "1.mp4"))],
            )
            t0 = time.time()
            while time.time() - t0 < 300:
                c = get(f"/api/range/{nm2}/check")
                if c.get("finished") or c.get("failed"):
                    break
                time.sleep(2)
            if log.check("check with a tour swing", "finished", c.get("finished"), c):
                log.note(
                    "check with a tour swing",
                    "result",
                    f"{c['check']['start_urgency']} -> {c['check']['urgency']}, passed {c['check']['passed']}",
                )

        # E. bad input
        print("\nE. Bad input")
        nm3 = post("/api/range/from-swings", {"swings": pick, "bucket": 35})["name"]
        n_blocks = len(get(f"/api/range/{nm3}")["plan"]["blocks"])
        for b in (-1, n_blocks, 999, "x"):
            code, _ = req("POST", f"/api/range/{nm3}/progress", {"block": b, "done": True}, expect=None)
            log.check("bad input", f"block {b!r}: 400", code == 400, code)
        for f in (0, 11, "great", True, 5.5):
            code, body = req("POST", f"/api/range/{nm3}/progress", {"block": 0, "feel": f}, expect=None)
            log.check(
                "bad input", f"feel {f!r}", (code == 200) if f == 5.5 else (code == 400), f"{code} {body}"
            )
        code, _ = req("GET", "/api/range/does-not-exist", expect=None)
        log.check("bad input", "unknown range session: 404", code == 404, code)
        for p in (
            "/api/sessions/..%2F..%2Fetc/images/passwd",
            "/api/sessions/x/images/..%2F..%2F..%2Fserver.py",
            "/api/nope",
        ):
            code, body = req("GET", p, expect=None)
            log.check("bad input", f"GET {p}: 404, not a file", code == 404, f"{code} {str(body)[:60]}")
        if ci is not None:
            req("POST", f"/api/range/{nm3}/check", files=[("clip", os.path.join(CLIPS, "broken.mov"))])
            t0 = time.time()
            while time.time() - t0 < 120:
                c = get(f"/api/range/{nm3}/check")
                if c.get("finished") or c.get("failed"):
                    break
                time.sleep(2)
            log.check(
                "bad input",
                "broken check clip: fails, no crash",
                c.get("failed") and not c.get("finished"),
                c,
            )
            log.note(
                "bad input",
                "broken check clip: server reason",
                c.get("error") or "none (app shows its generic 'couldn't read that swing' line)",
            )
            req("POST", f"/api/range/{nm3}/check", files=[("clip", os.path.join(CLIPS, "nobody.mp4"))])
            t0 = time.time()
            while time.time() - t0 < 120:
                c = get(f"/api/range/{nm3}/check")
                if c.get("finished") or c.get("failed"):
                    break
                time.sleep(2)
            log.check(
                "bad input",
                "check clip with nobody: fails, no crash",
                c.get("failed") and not c.get("finished"),
                c,
            )
            log.note(
                "bad input",
                "check clip with nobody: server reason",
                c.get("error") or "none (app shows its generic line)",
            )
    finally:
        os.killpg(srv.pid, signal.SIGTERM)
        for r in rows:
            r.pop("state", None)
        json.dump(
            {"checks": log.rows, "swings": rows, "sessions_dir": SESS},
            open(os.path.join(OUT, "report.json"), "w"),
            indent=2,
        )
        write_md(log, rows)
        if not a.keep:
            shutil.rmtree(SESS, ignore_errors=True)
    bad = [r for r in log.rows if r["ok"] is False]
    print(
        f"\n{sum(r['ok'] is True for r in log.rows)} passed, {len(bad)} failed, "
        f"{sum(r['ok'] is None for r in log.rows)} notes. "
        f"Report: tests/out/report.md"
    )
    sys.exit(1 if bad else 0)


def write_md(log, rows):
    """Write tests/out/report.md: one row per swing scenario, then failed checks and notes."""
    L = [
        "# End-to-end test report",
        "",
        f"{time.strftime('%Y-%m-%d %H:%M')}",
        "",
        "## Swings",
        "",
        "| Scenario | What | Time | Result | Overall | Fix first | Impact by | Lefty | Phase error (ms) |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for r in sorted(rows, key=lambda r: r["scenario"]):
        res = "crash" if r.get("crash") else (f"failed: {r.get('error')}" if r.get("failed") else "plan")
        L.append(
            f"| {r['scenario']} | {r.get('what')} | {r.get('secs', '')} s | {res} | "
            f"{r.get('overall', '')} | {r.get('fix_first', '')} | "
            f"{r.get('impact_source', '')} | {r.get('lefty', '')} | {r.get('phase_err_ms', '')} |"
        )
    L += ["", "## Failed checks", ""] + [
        f"- **{r['area']}**: {r['name']} — {r['detail']}" for r in log.rows if r["ok"] is False
    ]
    L += ["", "## Notes", ""] + [
        f"- **{r['area']}**: {r['name']} — {r['detail']}" for r in log.rows if r["ok"] is None
    ]
    open(os.path.join(OUT, "report.md"), "w").write("\n".join(L) + "\n")


if __name__ == "__main__":
    main()
