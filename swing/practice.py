"""Practice ladders: how a measured fault turns into practice.

Design (research notes: practice-research.md in the project):
- Faults are grouped into families that match TPI's swing characteristics where they exist.
- Each family is a 4-rung ladder, easy -> realistic (blocked -> random practice):
    1 Hold   the position, checked live by the phone
    2 Slow   half swings with a prop that gives its own feedback
    3 70%    full swings with the feel, balls
    4 Full   full speed, a new target every ball (random practice), then a check-in
- Severity sets the starting rung (7-10 starts at 1, 4-6 starts at 2): our hypothesis,
  based on the challenge-point idea, to be tested with before/after sessions.
- Cues point at the club, a prop or a target (external focus), not at body parts.
- Every drill says how you know you did it right or wrong, so practice works without the phone.
- Drills use only gear every golfer has at a range: clubs, balls, tees, the golf bag, a
  headcover or towel, and a phone. No walls, chairs or alignment sticks.
- The range session's check swing decides moving up a rung next time.
"""

RUNGS = {1: "Hold", 2: "Slow", 3: "70%", 4: "Full"}
TARGET = 4  # check-in urgency at or below this = passed

# ------------------------------------------------------------------ families
FAMILIES = {
    "address": {
        "label": "Address posture",
        "tpi": None,
        "metrics": ["hip_bend", "knee_bend", "hip_depth", "chest_over_toes"],
        "why": "Your setup angles decide what your body can do in the swing. Most swing faults start here, so it's the cheapest thing to fix.",
    },
    "arm_hang": {
        "label": "Arm hang",
        "tpi": None,
        "metrics": ["hand_reach", "hand_height"],
        "why": "Where your hands hang sets your distance from the ball. Reaching or crowding forces the arms to fix it mid-swing.",
    },
    "backswing_posture": {
        "label": "Backswing posture",
        "tpi": "Flat Shoulder Plane",
        "metrics": ["spine_change_top", "trail_knee_change_top"],
        "why": "Changing height or straightening the trail leg going back means you have to find your posture again on the way down.",
    },
    "trail_arm": {
        "label": "Trail arm",
        "tpi": "Flying Elbow",
        "metrics": ["trail_elbow_top"],
        "why": "TPI calls a flying elbow a style more than a fault. Many good players have it. Work on it only if nothing bigger is flagged.",
    },
    "early_extension": {
        "label": "Early extension",
        "tpi": "Early Extension",
        "metrics": ["early_extension", "spine_change_impact"],
        "why": "Hips moving toward the ball push the arms out of the way and raise the body through impact. The usual results are blocks, hooks and thin or heel strikes.",
    },
    "head": {
        "label": "Head movement",
        "tpi": "Loss of Posture",
        "metrics": ["head_rise_impact", "head_toward_ball_impact"],
        "why": "A head that rises or moves toward the ball usually means the body is leaving its posture. If early extension is also flagged, fix that first.",
    },
    "swing_plane": {
        "label": "Swing plane",
        "tpi": "Over the Top",
        "metrics": ["club_plane_down", "club_plane_back"],
        "why": "Halfway down, the butt of the club should point at the ball. Steeper than that and the club comes over the top: pulls and slices. Flatter and it gets stuck behind you: pushes and hooks.",
    },
}
FAMILY_OF = {m: f for f, d in FAMILIES.items() for m in d["metrics"]}


def slug(name: str) -> str:
    """URL-safe id from a drill name: "Post up at impact" -> "post-up-at-impact"."""
    import re

    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def drill(
    name: str, setup: str, move: str, cue: str, good: str, bad: str, dose: str, minutes: int, check: str
) -> dict:
    """check: 'live' (phone checks it), 'self' (the prop tells you), 'checkin' (film swings after).
    id: stable key (slug of the name) for detail pages and "seen it" tracking. gear and media are
    filled in below from GEAR and the media folder."""
    return {
        "id": slug(name),
        "name": name,
        "setup": setup,
        "move": move,
        "cue": cue,
        "good": good,
        "bad": bad,
        "dose": dose,
        "minutes": minutes,
        "check": check,
        "gear": [],
        "media": None,
    }


MIXED = drill(
    "New target every ball",
    "Pick 4 or 5 different targets on the range: flags, yardage signs, a patch of grass.",
    "Switch target every ball and do your full pre-shot routine each time. Keep the feel from the earlier blocks.",
    "Commit to the target, not the position.",
    "The feel survives while you think about the target.",
    "It only works when you think about it: go back to the feel block next time.",
    "1 ball per target, rotate",
    8,
    "self",
)

# Gear every golfer has at a range: clubs, balls, tees, the golf bag, a headcover or towel, a phone.
LADDERS = {
    "address": {
        1: [
            drill(
                "Club on the hip crease",
                "Hold a club horizontally across the front of your hips, both hands on it.",
                "Push the club back into your hip crease and let your chest tip forward over it until your arms could hang straight down. Hold 5 seconds.",
                "Fold around the club.",
                "Your back stays flat and your weight sits over the middle of your feet.",
                "Your back rounds, or your weight rocks onto your heels or toes.",
                "10 holds",
                3,
                "live",
            )
        ],
        2: [
            drill(
                "Setup reps",
                "Ball on a tee, club in hand.",
                "Walk in, set up to the ball, hold 3 seconds, step away. No swing. Repeat.",
                "Sole the club flat behind the ball before your feet settle.",
                "The club sole sits flat and you feel balanced over the middle of your feet.",
                "The toe or heel of the club is up in the air.",
                "10 setups",
                3,
                "live",
            )
        ],
        3: [
            drill(
                "Setup, then hit",
                "Use the setup-reps routine before every ball.",
                "Hit balls at about 70% speed, doing the full routine every time.",
                "Same club-sole check, every ball.",
                "Every ball starts from the same setup.",
                "You rush the routine after a few balls.",
                "",
                6,
                "self",
            )
        ],
        4: [MIXED],
    },
    "arm_hang": {
        1: [
            drill(
                "Hang and grip",
                "Hinge into your setup with no club.",
                "Let your arms hang straight down, then bring the club to your hands and grip it right there. Hold 5 seconds.",
                "Leave room to slide one hand between the grip end and your thighs.",
                "One hand fits between grip and thighs, snugly.",
                "Two hands fit (reaching) or none does (crowded).",
                "10 holds",
                3,
                "live",
            )
        ],
        2: [
            drill(
                "Tee where the club lands",
                "Hang and grip as before.",
                "Lower the club straight down from where your hands hang and push a tee into the ground where the clubhead lands. Set up to that tee each time.",
                "Let the clubhead choose the ball position.",
                "You set up to the same tee without shuffling your feet.",
                "You shuffle your feet after gripping to reach the ball.",
                "10 setups",
                3,
                "live",
            )
        ],
        3: [
            drill(
                "Hang, then hit",
                "Ball on the tee the club picked.",
                "Hit balls at about 70%, doing hang-and-grip before every ball.",
                "One hand's gap, every ball.",
                "The gap is the same every ball.",
                "The gap grows as you go.",
                "",
                6,
                "self",
            )
        ],
        4: [MIXED],
    },
    "backswing_posture": {
        1: [
            drill(
                "Bag on the trail pocket",
                "Stand your golf bag right behind you so its top touches your trail back pocket at address.",
                "Turn slowly to the top and hold 3 seconds, keeping that pocket touching the bag.",
                "The trail pocket stays on the bag.",
                "The pocket stays on the bag and your head stays at the same height.",
                "You come off the bag, or you feel yourself stand up.",
                "10 holds",
                3,
                "live",
            )
        ],
        2: [
            drill(
                "Ball under the trail foot",
                "Put a golf ball under the outside edge of your trail foot.",
                "Hit balls with slow half swings without letting the ball under your foot roll out.",
                "Keep the ball pinned under the outside of your shoe.",
                "The ball stays put and the trail knee keeps its flex.",
                "The ball squirts out or your weight rolls to the outside of the foot.",
                "",
                6,
                "self",
            )
        ],
        3: [
            drill(
                "Trail pocket feel, 70% swings",
                "Bag back in your stand, out of the way.",
                "Hit balls at about 70%, feeling the trail pocket turn back toward where the bag was.",
                "Turn the trail pocket behind you, not up.",
                "Balanced finish, center strike.",
                "You catch it thin.",
                "",
                6,
                "self",
            )
        ],
        4: [MIXED],
    },
    "trail_arm": {
        1: [
            drill(
                "Headcover at the top",
                "Tuck a headcover or folded towel under your trail armpit.",
                "Swing slowly to the top and hold 3 seconds without dropping it.",
                "Keep the headcover pinned.",
                "It's still there at the top.",
                "It drops before you reach the top.",
                "10 holds",
                3,
                "live",
            )
        ],
        2: [
            drill(
                "Headcover half swings",
                "Headcover under the trail armpit.",
                "Hit balls with slow half swings, through to the finish, without dropping it early.",
                "Swing the club, keep the headcover.",
                "It falls only after impact.",
                "It falls in the backswing.",
                "",
                5,
                "self",
            )
        ],
        3: [
            drill(
                "Headcover feel, 70% swings",
                "No headcover.",
                "Hit balls at about 70% with the headcover feel.",
                "Club over the trail shoulder at the top.",
                "Center strikes, ball starting on line.",
                "The ball starts left and curves (an over-the-top pattern).",
                "",
                6,
                "self",
            )
        ],
        4: [MIXED],
    },
    "early_extension": {
        1: [
            drill(
                "Bag at impact",
                "Stand your golf bag right behind you so it just touches your back pockets at address.",
                "Move slowly from the top to your impact position and hold 3 seconds. Your lead pocket should be touching the bag.",
                "Turn the lead pocket into the bag.",
                "At impact the lead pocket is on the bag.",
                "You lose the bag: your hips moved toward the ball.",
                "10 holds",
                3,
                "live",
            )
        ],
        2: [
            drill(
                "Bag half swings",
                "Same bag setup.",
                "Hit balls with slow half swings, keeping your lead pocket brushing the bag through impact.",
                "Lead pocket brushes the bag through the ball.",
                "Contact all the way through.",
                "You come off the bag before the club reaches the ball.",
                "",
                6,
                "self",
            )
        ],
        3: [
            drill(
                "Bag feel, 70% swings",
                "Bag moved a step further back so you won't hit it.",
                "Hit balls at about 70%, feeling your backside turn back toward where the bag was.",
                "Lead pocket turns back, not in.",
                "Center strike, ball starting on line.",
                "The ball goes right or hooks left: the hips moved in.",
                "",
                6,
                "self",
            )
        ],
        4: [MIXED],
    },
    "swing_plane": {
        1: [
            drill(
                "Grip end at the ball",
                "Set up to a ball with a club.",
                "Swing slowly to the top, then bring your hands down to hip height and stop. Hold 3 seconds and look at where the grip end points.",
                "Grip end points at the ball.",
                "The grip end points at the ball, or the line it sits on.",
                "It points at your toes: the club is steep, coming over the top.",
                "10 holds",
                3,
                "self",
            )
        ],
        2: [
            drill(
                "Headcover outside the ball",
                "Tee a ball. Set a headcover on the ground just past it, on the far side from you, a few inches behind the ball.",
                "Hit balls with slow half swings without touching the headcover.",
                "Miss the headcover, hit the ball.",
                "The headcover stays put and the ball starts on line.",
                "You clip the headcover: the club came from outside the line.",
                "",
                6,
                "self",
            )
        ],
        3: [
            drill(
                "Club drops behind you, 70% swings",
                "Headcover away, ball on a tee.",
                "Hit balls at about 70%, letting the club drop down behind you before it swings out to the ball.",
                "Swing out to right field.",
                "The ball starts right of the target and curves back, or flies straight.",
                "The ball starts left: the club still comes over the top.",
                "",
                6,
                "self",
            )
        ],
        4: [MIXED],
    },
    "head": {
        1: [
            drill(
                "Club on the cap",
                "Hold a club upside down in your trail hand, grip end resting lightly on the front of your cap brim, clubhead on the ground. (Or prop the phone and use the camera check.)",
                "With your lead arm only, move slowly from the top to impact and hold 3 seconds without pushing the grip end.",
                "The cap stays under the grip end.",
                "The grip end doesn't move.",
                "Your cap pushes the club up or forward.",
                "10 holds",
                3,
                "live",
            )
        ],
        2: [
            drill(
                "Feet together",
                "Feet touching, ball in the middle of your stance.",
                "Hit balls with slow half swings. Any move toward the ball makes you lose balance right away.",
                "Hold every finish for 3 seconds.",
                "You can hold every finish.",
                "You stumble toward the ball.",
                "",
                5,
                "self",
            )
        ],
        3: [
            drill(
                "Watch the tee, 70% swings",
                "Ball on a tee.",
                "Hit balls at about 70% and keep looking at the tee until after the ball is gone.",
                "See the tee after impact.",
                "You see the tee still in the ground.",
                "You look up before impact.",
                "",
                6,
                "self",
            )
        ],
        4: [MIXED],
    },
}

# ------------------------------------------------------------------ direction variants
# Where the fix depends on which way you're off, these replace the family's rung for that
# direction. Anything not listed uses the family ladder (it works both ways).
_SPINE = drill(
    "Club down the spine",
    "Hold a club along your back so it touches your tailbone, between your shoulder blades and the back of your head.",
    "Hinge forward from the hips until your arms could hang straight down, keeping all three touches. Hold 5 seconds.",
    "Three touches on the club.",
    "Tailbone, back and head all stay on the club, weight over the middle of your feet.",
    "Your head or back comes off the club: you're rounding over instead of hinging.",
    "10 holds",
    3,
    "live",
)
_HINGE_FIRST = drill(
    "Hinge first, then soften",
    "Club in hand, legs straight.",
    "Hinge from the hips until the club touches the ground, then just unlock your knees. Hold 5 seconds.",
    "Unlock the knees, don't sit.",
    "Your knees are just soft and your backside is behind your heels.",
    "You sank down into a squat after hinging.",
    "10 holds",
    3,
    "live",
)
_LACES = drill(
    "Kneecaps over the laces",
    "Set up normally with a club.",
    "Look down and flex your knees until your kneecaps sit over your shoelaces. Hold 5 seconds.",
    "Kneecaps over the laces.",
    "You can just see your laces past your knees.",
    "Your knees are locked, or past your toes.",
    "10 holds",
    3,
    "live",
)
_SHOULDER_CLUB = drill(
    "Club across the shoulders",
    "Get into your setup, then hold a club across the front of your shoulders with both arms crossed over it.",
    "Turn slowly to the top and hold 3 seconds. Look at where the lead end of the club points.",
    "Lead end of the club points at the ball.",
    "The club points at or just past the ball and your head stays the same height.",
    "It points at your toes: you dipped down instead of turning.",
    "10 holds",
    3,
    "live",
)
_TALL_HALF = drill(
    "Tall turn half swings",
    "Ball on a tee, half swings.",
    "Make the same shoulder turn as the club-across-the-shoulders hold, then hit the ball.",
    "Same height at the top.",
    "Clean contact off the tee, no ground first.",
    "You hit the ground before the ball: you dipped.",
    "",
    6,
    "self",
)
_TALL_70 = drill(
    "Tall turn, 70% swings",
    "Ball on the ground.",
    "Hit balls at about 70%, keeping your eyes level as you turn back.",
    "Turn level, not down.",
    "Ball first, then a shallow divot.",
    "Fat shots or a deep divot.",
    "",
    6,
    "self",
)
_KNEE_HOLD = drill(
    "Trail knee stays put",
    "Set up with a ball on the ground just outside your trail knee.",
    "Turn slowly to the top and hold 3 seconds. The trail knee should stay where it started.",
    "The knee stays over the ball on the ground.",
    "Your trail knee hasn't moved toward the target or the ball.",
    "Your trail knee caves in toward the target.",
    "10 holds",
    3,
    "live",
)
_KNEE_HALF = drill(
    "Firm trail knee half swings",
    "Ball on a tee.",
    "Hit balls with slow half swings, keeping the trail knee's flex the same at the top as at address.",
    "The trail pocket turns, the knee stays.",
    "You feel pressure on the inside of your trail foot at the top.",
    "You feel your weight roll to the outside of your lead foot.",
    "",
    6,
    "self",
)
_POST = drill(
    "Post up at impact",
    "Set up with a club, no ball.",
    "Move slowly from the top to impact and hold 3 seconds: lead leg straightening, belt buckle turning to the target, chest still over the ball.",
    "Push the ground away with the lead foot.",
    "Your lead leg is nearly straight and your weight is on the lead foot.",
    "Both knees are still bent and your backside dropped toward the ground.",
    "10 holds",
    3,
    "live",
)
_POST_HALF = drill(
    "Post-up half swings",
    "Ball on a tee.",
    "Hit balls with slow half swings and finish standing on a straight lead leg.",
    "Finish tall on the lead leg.",
    "You finish tall with almost no weight on the trail foot.",
    "You finish low and squatting, or hit the ground first.",
    "",
    6,
    "self",
)
_POST_70 = drill(
    "Post-up feel, 70% swings",
    "Ball on the ground.",
    "Hit balls at about 70%, pushing up off the lead foot through the ball.",
    "Up and through, not down.",
    "Ball first, then a shallow divot.",
    "Fat shots: you dove down.",
    "",
    6,
    "self",
)
_FINISH = drill(
    "Finish tall",
    "Club in hand, no ball.",
    "Swing slowly to a full finish and hold 5 seconds: belt buckle at the target, standing tall on the lead foot.",
    "Belt buckle to the target.",
    "Balanced, tall, trail toe just touching the ground.",
    "You fall back or your weight stays on the trail foot.",
    "10 holds",
    3,
    "live",
)
_WALK = drill(
    "Step-through half swings",
    "Ball on a tee.",
    "Hit balls with slow half swings and step the trail foot forward toward the target right after impact.",
    "Walk after the ball.",
    "Your trail foot steps past your lead foot without stumbling.",
    "You can't step: your weight was still back.",
    "",
    6,
    "self",
)
_FINISH_70 = drill(
    "Finish tall, 70% swings",
    "Ball on the ground.",
    "Hit balls at about 70% and hold a tall finish for 3 seconds every ball.",
    "Hold the finish, facing the target.",
    "You hold every finish facing the target.",
    "You fall back or step backward.",
    "",
    6,
    "self",
)

_HC_INSIDE = drill(
    "Headcover inside the ball",
    "Tee a ball. Set a headcover on the ground between you and the ball, a few inches behind it.",
    "Hit balls with slow half swings without touching the headcover.",
    "Miss the headcover, hit the ball.",
    "The headcover stays put and the ball starts on line.",
    "You clip the headcover: the club came from too far inside.",
    "",
    6,
    "self",
)
_IN_FRONT_70 = drill(
    "Hands in front, 70% swings",
    "Ball on a tee.",
    "Hit balls at about 70%, keeping your hands in front of your chest as you start down.",
    "Swing at the target, not right of it.",
    "The ball starts on line and flies straight.",
    "The ball starts right or hooks: the club is still stuck behind you.",
    "",
    6,
    "self",
)
_HALF_BACK = drill(
    "Grip end at the ball, going back",
    "Set up to a ball with a club.",
    "Swing back slowly until your hands are at hip height and stop. Hold 3 seconds and look at where the grip end points.",
    "Grip end points at the ball.",
    "The grip end points at the ball, or the line it sits on.",
    "It points at your toes (steep) or out past the ball (flat, the club is behind you).",
    "10 holds",
    3,
    "self",
)
_ROLL_BACK = drill(
    "Roll the ball back",
    "Set a second ball on the ground just behind the clubhead at address.",
    "Start the backswing by rolling that ball straight back along the ground, then keep swinging. Slow half swings.",
    "Roll the ball straight back.",
    "The ball rolls straight back away from the target.",
    "You jump over the ball: the club went up too steeply.",
    "",
    6,
    "self",
)
_HC_BEHIND = drill(
    "Headcover behind, inside",
    "Tee a ball. Set a headcover on the ground a foot behind the ball, just inside the line toward your feet.",
    "Hit balls with slow half swings, taking the club back without touching the headcover.",
    "Clubhead stays outside the headcover.",
    "The club goes back over the headcover, not into it.",
    "You hit the headcover: the club whipped inside, behind you.",
    "",
    6,
    "self",
)
_HALF_BACK_70 = drill(
    "Halfway back feel, 70% swings",
    "Ball on a tee.",
    "Hit balls at about 70%, feeling the grip end point at the ball when your hands pass your hip.",
    "Grip end at the ball.",
    "Center strikes and a straight start.",
    "Pulls or pushes: the club is off plane early.",
    "",
    6,
    "self",
)

VARIANTS = {
    # address: bent over, chest too far over the toes, hips too far back -> flatten the back, hinge less
    ("hip_bend", 1): {1: [_SPINE]},
    ("chest_over_toes", 1): {1: [_SPINE]},
    ("hip_depth", 1): {1: [_SPINE]},
    ("knee_bend", 1): {1: [_HINGE_FIRST]},
    ("knee_bend", -1): {1: [_LACES]},
    # backswing: dipping down instead of standing up
    ("spine_change_top", 1): {1: [_SHOULDER_CLUB], 2: [_TALL_HALF], 3: [_TALL_70]},
    ("trail_knee_change_top", 1): {1: [_KNEE_HOLD], 2: [_KNEE_HALF]},
    # impact: diving down / hips going away instead of thrusting in
    ("early_extension", -1): {1: [_POST], 2: [_POST_HALF], 3: [_POST_70]},
    ("spine_change_impact", 1): {1: [_POST], 2: [_POST_HALF], 3: [_POST_70]},
    # head: dropping or hanging back instead of rising or lunging
    ("head_rise_impact", -1): {1: [_FINISH], 2: [_WALK], 3: [_FINISH_70]},
    ("head_toward_ball_impact", -1): {1: [_FINISH], 2: [_WALK], 3: [_FINISH_70]},
    # plane: the family ladder fixes a steep, over-the-top downswing
    ("club_plane_down", -1): {2: [_HC_INSIDE], 3: [_IN_FRONT_70]},
    ("club_plane_back", 1): {1: [_HALF_BACK], 2: [_ROLL_BACK], 3: [_HALF_BACK_70]},
    ("club_plane_back", -1): {1: [_HALF_BACK], 2: [_HC_BEHIND], 3: [_HALF_BACK_70]},
}


def ladder(family: str, metric: str | None = None, side: int = 0) -> dict[int, list[dict]]:
    """The 4 rungs for this fault, using the direction's drills where they differ."""
    out = {r: list(d) for r, d in LADDERS[family].items()}
    for r, d in VARIANTS.get((metric, side), {}).items():
        out[r] = list(d)
    return out


# ------------------------------------------------------------------ gear (common range gear only)
GEAR = {
    "club-on-the-hip-crease": ["club"],
    "setup-reps": ["club", "ball", "tee", "phone"],
    "setup-then-hit": ["club", "balls"],
    "hang-and-grip": ["club", "phone"],
    "tee-where-the-club-lands": ["club", "tee", "phone"],
    "hang-then-hit": ["club", "balls", "tee"],
    "bag-on-the-trail-pocket": ["club", "bag", "phone"],
    "ball-under-the-trail-foot": ["club", "balls"],
    "trail-pocket-feel-70-swings": ["club", "balls"],
    "bag-feel-70-swings": ["club", "balls"],
    "headcover-at-the-top": ["club", "headcover", "phone"],
    "headcover-half-swings": ["club", "balls", "headcover"],
    "headcover-feel-70-swings": ["club", "balls"],
    "bag-at-impact": ["club", "bag", "phone"],
    "bag-half-swings": ["club", "balls", "bag"],
    "club-on-the-cap": ["club", "phone"],
    "feet-together": ["club", "balls"],
    "watch-the-tee-70-swings": ["club", "balls", "tee"],
    "new-target-every-ball": ["club", "balls"],
    "club-down-the-spine": ["club", "phone"],
    "hinge-first-then-soften": ["club", "phone"],
    "kneecaps-over-the-laces": ["club", "phone"],
    "club-across-the-shoulders": ["club", "phone"],
    "tall-turn-half-swings": ["club", "balls", "tee"],
    "tall-turn-70-swings": ["club", "balls"],
    "trail-knee-stays-put": ["club", "ball", "phone"],
    "firm-trail-knee-half-swings": ["club", "balls", "tee"],
    "post-up-at-impact": ["club", "phone"],
    "post-up-half-swings": ["club", "balls", "tee"],
    "post-up-feel-70-swings": ["club", "balls"],
    "grip-end-at-the-ball": ["club"],
    "headcover-outside-the-ball": ["club", "balls", "tee", "headcover"],
    "club-drops-behind-you-70-swings": ["club", "balls", "tee"],
    "headcover-inside-the-ball": ["club", "balls", "tee", "headcover"],
    "hands-in-front-70-swings": ["club", "balls", "tee"],
    "grip-end-at-the-ball-going-back": ["club"],
    "roll-the-ball-back": ["club", "balls"],
    "headcover-behind-inside": ["club", "balls", "tee", "headcover"],
    "halfway-back-feel-70-swings": ["club", "balls", "tee"],
    "finish-tall": ["club", "phone"],
    "step-through-half-swings": ["club", "balls", "tee"],
    "finish-tall-70-swings": ["club", "balls"],
}


def all_drills() -> dict[str, dict]:
    """Every distinct drill, by id."""
    seen = {}
    for fam in LADDERS.values():
        for ds in fam.values():
            for d in ds:
                assert seen.setdefault(d["id"], d) is d, f"two different drills share the id {d['id']}"
    for v in VARIANTS.values():
        for ds in v.values():
            for d in ds:
                seen.setdefault(d["id"], d)
    return seen


for _d in all_drills().values():
    _d["gear"] = GEAR.get(_d["id"], ["club", "balls"])

from swing import content as _content  # noqa: E402  (steps + short swing thoughts)

_content.apply(all_drills().values())


# Same ladder for both directions, with one direction-specific line on top of the focus card.
DIRECTION_HINTS = {
    ("hip_bend", -1): "Tip your chest further over the ball.",
    ("hip_bend", 1): "Stand a little taller.",
    ("knee_bend", -1): "Soften the knees more.",
    ("knee_bend", 1): "Straighten up a little: less squat.",
    ("hip_depth", -1): "Push your back pockets further back.",
    ("hip_depth", 1): "Back pockets in a little.",
    ("chest_over_toes", -1): "Let your chest come out over your toes.",
    ("chest_over_toes", 1): "Bring your chest back over the middle of your feet.",
    ("hand_reach", 1): "Stand closer: you're reaching.",
    ("hand_reach", -1): "Give your arms more room.",
    ("hand_height", -1): "Let the hands sit a little higher.",
    ("hand_height", 1): "Let the hands drop a little.",
    ("club_plane_down", 1): "Let the club drop behind you before it swings out.",
    ("club_plane_down", -1): "Keep your hands in front of your chest starting down.",
    (
        "trail_elbow_top",
        -1,
    ): "Your elbow is lower than most pros. That's a style, not a recognized fault: only work on it if it bothers you.",
}


# ------------------------------------------------------------------ plan + rung logic
def start_rung(urgency: int) -> int:
    """Where a fault's ladder starts: severe (7+) at Hold, anything else at Slow."""
    return 1 if urgency >= 7 else 2


def side_of(m: dict) -> int:
    """Which way a scored metric is off: -1 below the pro band, +1 above it."""
    return -1 if m["value"] < m["p15"] else 1


def focus_from_score(score: dict) -> dict | None:
    """The focus metric and its family from a scored session (uses scoring's ranking)."""
    ff = score.get("fix_first")
    if not ff:
        return None
    return {
        "metric": ff["key"],
        "label": ff["label"],
        "urgency": ff["urgency"],
        "issue": ff["issue"],
        "family": FAMILY_OF[ff["key"]],
        "side": side_of(ff),
        "style_note": ff.get("style_note"),
    }


def pass_target(start_urgency: int) -> int:
    """Highest check swing score that passes: TARGET for a fault that started above it, else 3 (back in
    the pro range). A fault that started at 4 has to change to pass."""
    return TARGET if start_urgency > TARGET else 3


def passed(checkin_urgency: int, start_urgency: int) -> bool:
    """Did the check swing reach its goal? The goal on screen comes from the same pass_target."""
    return checkin_urgency <= pass_target(start_urgency)
