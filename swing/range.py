"""Range sessions: 1-2 filmed swings + a bucket of balls -> a full coaching session.

Every ball in the bucket is assigned to a block:
  warm-up -> (hold drill, no balls, if severe) -> drill block -> feel block -> check swing
  -> random targets -> 9-hole game
Practice climbs from blocked/easy to random/realistic inside the one session (blocked -> random),
the check swing re-measures the focus and adapts the rest, and the 9-hole game makes the last
balls count like real shots.

Focus picking goes with the swings: the top fault at 4+ (after the style discount) is the focus,
with a warning if the evidence is thin. Only when nothing is above 3 does the session become a
structured target session: still a full plan, just no drills for a fault that may not be real.
"""

from collections.abc import Sequence

from . import practice as P
from .scoring import METRICS

BUCKETS = {"small": 35, "medium": 70, "large": 100}
CLUBS = ("driver", "wood", "iron", "wedge")
SETUP_FAMILIES = ("address", "arm_hang")  # faults measured at setup, where posture changes with the club


def balls_in(bucket: str | int) -> int:
    """A bucket is a name (small/medium/large) or a ball count from 10 to 200."""
    if bucket in BUCKETS:
        return BUCKETS[bucket]
    n = int(bucket)
    if not 10 <= n <= 200:
        raise ValueError("A bucket is 10 to 200 balls")
    return n


def club_note(focus: dict | None, club: str | None) -> str | None:
    """A caution when a setup fault was filmed with a shorter club than the pros used, else None.
    All 193 tour swings are drivers; with a shorter club everyone bends more and stands closer."""
    if not focus or club in (None, "driver") or focus["family"] not in SETUP_FAMILIES:
        return None
    a = "an" if club == "iron" else "a"
    return f"The pros here hit driver. With {a} {club} you naturally bend more and stand closer."


def choose_focus(session_score: dict, swing_scores: list[dict]) -> tuple[dict | None, str, str | None]:
    """session_score: scoring.score() of the median swing; swing_scores: one per filmed swing.
    Returns (focus dict or None, reason, warning or None).

    Goes with what the swings show: the top-ranked measurement outside the pro range (after the
    style discount) becomes the focus. If the evidence is thin (a 4 on one swing, or swings that
    disagree) it still coaches it, with a one-line warning. The check swing re-measures it anyway."""
    by = {m["key"]: m for m in session_score["metrics"]}
    for key in session_score["ranked"]:  # already ordered by priority
        m = by[key]
        u = m.get("rank_urgency", m["urgency"])  # a pinned-low elbow isn't a fault
        if u < 4:
            continue
        per = [
            x for s in swing_scores for x in s["metrics"] if x["key"] == key
        ]  # swings where it was measured
        flagged = [x for x in per if x["urgency"] >= 4]
        warning = None
        if len(per) >= 2 and len(flagged) < len(per):
            warning = (
                f"Only {len(flagged)} of your {len(per)} swings showed this. "
                "Working on it anyway; the swing check will tell you more."
            )
        elif len(per) == 1 and u == 4:
            warning = (
                "This is just outside the pro range on one swing. "
                "Working on it anyway; the swing check will tell you more."
            )
        return P.focus_from_score({"fix_first": m}), "fault", warning
    return None, "in_range", None


def focus_for(session_score: dict, family: str, metric: str | None = None) -> tuple[dict, str, str | None]:
    """ "Practice this": the focus is the fault the user picked, not the automatic one. Uses the
    named measurement, else the family's worst one in the latest swings."""
    fam = P.FAMILIES[family]
    by = {m["key"]: m for m in session_score["metrics"]}
    keys = [k for k in ([metric] if metric in fam["metrics"] else fam["metrics"]) if k in by]
    if not keys:  # club metrics: the club wasn't clear enough to measure; practice it anyway
        k = fam["metrics"][0]
        from swing.scoring import METRICS

        return (
            {
                "metric": k,
                "label": METRICS[k][0],
                "urgency": 0,
                "issue": None,
                "family": family,
                "side": 0,
                "style_note": None,
            },
            "chosen",
            "Your swings didn't show the club clearly enough to measure this. "
            "The drills still work; film in good light to measure it.",
        )
    m = max((by[k] for k in keys), key=lambda x: (x.get("rank_urgency", x["urgency"]), -x["priority"]))
    f = P.focus_from_score({"fix_first": m})
    if m["urgency"] <= 3:
        f["side"] = 0  # in range: no direction to correct, use the family's main ladder
    warning = (
        None
        if m["urgency"] > 3
        else f"Your {m['label'].lower()} is already in the pro range ({m['urgency']}). "
        "You can still practice it to keep it there."
    )
    return f, "chosen", warning


def summarize(plan: dict, progress: list[dict], check: dict | None) -> dict:
    """Results for the summary screen. Logging balls is optional: a block marked done with
    nothing logged counts as played, with no pass/fail."""
    rows, used = [], 0
    for b, p in zip(plan["blocks"], progress):
        n = p["hits"] + p["misses"]
        logged = n > 0
        used += n if logged else (b["balls"] if p["done"] else 0)
        target = (
            0.8 if b["kind"] == "drill" else 0.7 if b["kind"] == "feel" else 0.6
        )  # the block goals: 8, 7, 6 of 10
        rows.append(
            {
                "id": b.get("id"),
                "title": b["title"],
                "kind": b["kind"],
                "balls": b["balls"],
                "level": b.get("level"),
                "done": p["done"],
                "logged": logged,
                "feel": p.get("feel"),
                "hits": p["hits"],
                "n": n,
                "met": (p["hits"] / n >= target) if logged else None,
            }
        )
    out = {"blocks": rows, "balls_used": used}
    if plan.get("focus"):
        out["goal_met"] = check["passed"] if check else None
        r = next_rung(plan, check)
        out["next_rung"], out["next_level"] = r, P.RUNGS[r]
    else:
        t = [r for r in rows if r["kind"] in ("routine", "random") and r["logged"]]
        h, n = sum(r["hits"] for r in t), sum(r["n"] for r in t)
        out["goal_met"] = (h / n >= 0.6) if n else None
        out["target_hits"], out["target_n"] = h, n
    return out


def _split(total, parts):
    """Split `total` balls by weights, at least 1 each, summing exactly to total."""
    w = sum(p for p in parts)
    out = [max(1, round(total * p / w)) for p in parts]
    out[out.index(max(out))] += total - sum(out)  # rounding leftovers go to the biggest block
    return out


def block(
    kind: str,
    title: str,
    balls: int,
    goal: str,
    steps: Sequence[dict] = (),
    rung: int | None = None,
    note: str | None = None,
    fork: dict | None = None,
) -> dict:
    """rung: ladder level 1-4 (shown to the user as a level name, never as "rung").
    fork: for the check swing, what happens to the rest of the session on pass / fail."""
    return {
        "kind": kind,
        "title": title,
        "balls": balls,
        "goal": goal,
        "steps": list(steps),
        "rung": rung,
        "level": P.RUNGS.get(rung),
        "note": note,
        "fork": fork,
    }


WARMUP = P.drill(
    "Warm-up",
    "Wedge or short iron.",
    "Start with half swings, build to three-quarter swings. Pick a close target.",
    "Smooth tempo, solid contact.",
    "Clean contact by the end.",
    "Still chunking it: stay on half swings longer.",
    "",
    5,
    "self",
)
GAME = P.drill(
    "Play holes",
    "Picture a course you know (or make one up).",
    "Play each hole: driver or 3-wood off the tee to a fairway you pick between two markers, "
    "then the club for the second shot to a flag. Full routine every shot.",
    "One shot, one target, full routine.",
    "You hit the fairway or green.",
    "You missed it: note where and move on.",
    "2 balls per hole",
    10,
    "self",
)


from swing import content as _content  # noqa: E402

TARGET_WINDOW = P.drill(
    "Target window",
    "Pick a target and a window around it: about 10 yards wide for wedges, 30 for drivers.",
    "Hit every ball with your full pre-shot routine. Change clubs every 5 balls.",
    "Smallest target you can see.",
    "Inside the window.",
    "Outside the window.",
    "",
    8,
    "self",
)
_content.apply([WARMUP, GAME, TARGET_WINDOW])


def game_block(balls: int) -> dict:
    """The last block: play imaginary holes, 2 balls each (tee shot, then approach)."""
    holes = max(2, balls // 2)
    g = dict(GAME)
    g["name"] = f"Play {holes} holes"
    return block(
        "game", f"Play {holes} holes", balls, f"Hit {holes} of {holes * 2} fairways and greens", [g], rung=4
    )


def build(focus: dict | None, bucket: str | int, ladder_rung: int | None = None) -> dict:
    """Turn a bucket into the session's blocks, in order, with a ball count on each.

    focus: from choose_focus (or None for a target session). ladder_rung: where this fault's
    ladder stood last time, if this fault was worked on before. With a focus the session climbs
    from easy to realistic: warm-up, hold (only if severe), drill, feel, check swing, new targets,
    holes. The balls are split by fixed weights; one ball is kept back for the check swing."""
    n = balls_in(bucket)
    if focus is None:
        warm, routine, random_, game = _split(n, [0.15, 0.30, 0.25, 0.30])
        blocks = [
            block("warmup", "Warm-up", warm, "Clean contact on your last 5", [WARMUP]),
            block(
                "routine",
                "One target, full routine",
                routine,
                "Land 6 of every 10 inside your target window",
                [TARGET_WINDOW],
            ),
            block(
                "random", "New target every ball", random_, "Land 5 of every 10 inside the window", [P.MIXED]
            ),
            game_block(game),
        ]
        return _ids(
            {
                "bucket": bucket,
                "total": n,
                "focus": None,
                "goal": "Land 6 of every 10 balls inside your target window",
                "blocks": blocks,
            }
        )

    fam = focus["family"]
    lad = P.ladder(fam, focus["metric"], focus["side"])  # direction-specific drills where they differ
    start = ladder_rung or P.start_rung(focus["urgency"])
    drill_rung = max(2, start)  # rung 1 (Hold) uses no balls, so the ball drill is at least Slow
    warm, drill_b, feel, random_, game = _split(n - 1, [0.12, 0.28, 0.22, 0.20, 0.18])
    check = 1
    blocks = [block("warmup", "Warm-up", warm, "Clean contact on your last 5", [WARMUP])]
    if start == 1:
        blocks.append(
            block(
                "hold",
                "Get the position",
                0,
                "Hold it 10 times; check a few with the camera",
                lad[1],
                rung=1,
                note="No balls: rehearse the position first.",
            )
        )
    blocks += [
        block(
            "drill",
            lad[drill_rung][0]["name"],
            drill_b,
            "8 of every 10 with the drill's \"got it\"",
            lad[drill_rung],
            rung=drill_rung,
        ),
        block("feel", lad[3][0]["name"], feel, "7 of every 10 with the feel", lad[3], rung=3),
        block(
            "check",
            "Swing check",
            check,
            f"{focus['label']}: {P.pass_target(focus['urgency'])} or lower",
            fork={"pass": "new targets and holes", "fail": "more feel work"},
            steps=[
                P.drill(
                    "Film one swing",
                    "Prop the phone where you filmed before: behind you, on the target line.",
                    "Hit one normal swing and film it. The app scores your "
                    + focus["label"].lower()
                    + " and adjusts the rest of the session.",
                    "Just swing: don't think about the drill.",
                    "",
                    "",
                    "1 ball",
                    2,
                    "checkin",
                )
            ],
        ),
        block(
            "random", "New target every ball", random_, "Keep the feel on 6 of every 10", [P.MIXED], rung=4
        ),
        game_block(game),
    ]
    return _ids(
        {
            "bucket": bucket,
            "total": n,
            "focus": focus,
            "start_rung": start,
            "drill_rung": drill_rung,
            "goal": f"{focus['label']} to {P.pass_target(focus['urgency'])} on the swing check",
            "blocks": blocks,
        }
    )


def coach_pick(plan: dict, drill: dict, rung: int) -> None:
    """Put the drill a coach assigned first in the plan: in the block at its level, else in the ball drill."""
    drills = [b for b in plan["blocks"] if b["kind"] in ("hold", "drill")]
    b = next((b for b in drills if b["rung"] == rung), drills[-1])
    b["steps"] = [drill] + [d for d in b["steps"] if d["id"] != drill["id"]]
    b["note"] = "Your coach picked this drill."
    if b["kind"] == "drill":
        b["title"] = drill["name"]


def _ids(plan):
    """Give every block a stable id (kind-position) the app uses to save progress per block."""
    for i, b in enumerate(plan["blocks"]):
        b["id"] = f"{b['kind']}-{i}"
    return plan


def adapt(plan: dict, check_urgency: int) -> dict:
    """After the check swing. Passed -> the plan continues to new targets and holes. Not yet -> the
    rest of the bucket goes back to the drill and the feel block, so the last balls aren't spent
    grooving the old move."""
    focus = plan["focus"]
    passed = P.passed(check_urgency, focus["urgency"])
    if not passed:
        lad = P.ladder(focus["family"], focus["metric"], focus["side"])
        r = plan.get("drill_rung", 2)
        ci = next(i for i, b in enumerate(plan["blocks"]) if b["kind"] == "check")
        rest = plan["blocks"][ci + 1 :]
        balls = [b["balls"] for b in rest] + [0, 0]  # keep every ball: same bucket, new blocks
        plan["blocks"][ci + 1 :] = [
            block(
                "drill",
                f"More {lad[r][0]['name'][0].lower() + lad[r][0]['name'][1:]}",
                balls[0],
                "8 of every 10 with the drill's \"got it\"",
                lad[r],
                rung=r,
            ),
            block("feel", lad[3][0]["name"], sum(balls[1:]), "7 of every 10 with the feel", lad[3], rung=3),
        ]
        _ids(plan)
    return {"passed": passed, "urgency": check_urgency, "start_urgency": focus["urgency"]}


def next_rung(plan: dict, check: dict | None) -> int:
    """Where this fault's ladder starts next time: one level up after a pass."""
    start = plan.get("start_rung") or 2
    return min(4, start + 1) if check and check.get("passed") else start


def label(key: str) -> str:
    """Display name of a metric."""
    return METRICS[key][0]
