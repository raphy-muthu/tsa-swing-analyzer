"""Practice plan: the fix-first fault -> why it matters -> drills -> how you'll know it's fixed.
Drills are standard teaching drills; check them against your coach's advice."""

TARGET = 4     # urgency to aim for: back among the pros

# (metric, side) -> (why it matters, [(drill, how, dose)])   side: -1 too low, +1 too high
DRILLS = {
    ("hip_bend", -1): ("Standing too tall at address makes the arms swing around the body and the club shallow and flat.",
        [("Club-on-spine hinge", "Hold a club along your spine touching the back of your head and tailbone. Hinge from the hips, not the waist, keeping all three contact points, until your arms hang straight down.", "10 setups before every session"),
         ("Hang-and-grip", "From that hinge, let your arms hang, then grip the club exactly where they hang.", "10 reps")]),
    ("hip_bend", 1): ("Bending over too far puts weight on the toes and usually makes you stand up through the ball to make room.",
        [("Club-on-spine hinge", "Same club-on-spine check, but stop hinging as soon as your arms hang freely. Feel weight in the middle of your feet.", "10 setups before every session")]),
    ("knee_bend", -1): ("Straight legs lock the hips, so they can't turn and the upper body has to do everything.",
        [("Athletic flex", "Flex the knees until your kneecaps sit over your shoelaces. You should feel ready to jump.", "10 setups")]),
    ("knee_bend", 1): ("Squatting lowers you, and you'll rise during the swing to get back up. That's a head-and-spine fault waiting to happen.",
        [("Athletic flex", "Soften the knees only until the kneecaps are over your shoelaces, no further toward the toes.", "10 setups")]),
    ("hip_depth", -1): ("Without hips back there's no room for the arms, which tends to cause early extension later.",
        [("Wall touch setup", "Stand with your back to a wall, heels a foot away. Hinge until your backside just touches the wall.", "10 setups")]),
    ("hip_depth", 1): ("Hips pushed far back tilt weight to the toes and over-arch the lower back.",
        [("Wall touch setup", "Move closer to the wall so your backside touches it with less hinge. Weight stays mid-foot.", "10 setups")]),
    ("chest_over_toes", -1): ("Chest behind the toes means weight is in the heels and the hands get pushed away.",
        [("Shoulder plumb line", "Hold a club against the front of your trail shoulder and let it hang. It should point at your toes.", "10 setups")]),
    ("chest_over_toes", 1): ("Chest too far over the toes tips you forward and you'll fall toward the ball.",
        [("Shoulder plumb line", "Same check: the hanging club should point at the toes, not past them. Shift weight back to mid-foot.", "10 setups")]),
    ("hand_reach", 1): ("Reaching for the ball pulls you onto your toes and makes the hands move out in the downswing.",
        [("Let them hang", "Hinge, let your arms hang straight down from your shoulders, then grip. Leave about a hand's width between the grip end and your thighs.", "10 setups"),
         ("Stand closer", "Take your normal setup, then shuffle half a step closer to the ball and re-check the hang.", "every setup")]),
    ("hand_reach", -1): ("Hands too close cramps the arms, so they have no room to swing down.",
        [("Let them hang", "Let the arms hang from the shoulders and grip there. About a hand's width between grip end and thighs.", "10 setups")]),
    ("hand_height", -1): ("Low hands bow the wrists and change the club's lie at impact.",
        [("Grip at the belt", "At address the grip end should point roughly at your belt buckle. Raise the hands until it does.", "10 setups")]),
    ("hand_height", 1): ("High hands stiffen the arms and flatten the swing.",
        [("Grip at the belt", "Let the hands settle so the grip end points at your belt buckle, not your stomach.", "10 setups")]),
    ("spine_change_top", -1): ("Standing up in the backswing changes your height. You then have to drop back down perfectly to hit the ball.",
        [("Trail glute on wall", "Set up with your trail glute touching a wall. Make slow backswings keeping it on the wall to the top.", "3 x 10 slow reps"),
         ("Chest-down turns", "Arms crossed on your chest, turn back keeping your chest pointing at the ground.", "2 x 10")]),
    ("spine_change_top", 1): ("Bending over more in the backswing usually means a reverse tilt toward the target.",
        [("Chest-down turns", "Arms crossed, turn back so the trail shoulder goes behind you rather than down.", "2 x 10")]),
    ("trail_elbow_top", 1): ("A flying trail elbow puts the club across the line at the top and steep on the way down.",
        [("Towel under the arms", "Tuck a towel under both armpits and make half swings without dropping it.", "3 x 10"),
         ("Elbow points down", "At the top, check in a mirror that your trail elbow points at the ground, not behind you.", "10 slow reps")]),
    ("trail_elbow_top", -1): ("An elbow pinned too tight shortens the backswing and can trap the club behind you.",
        [("Wide takeaway", "Feel the hands stay farther from the chest going back. Let the elbow fold only at the end.", "2 x 10")]),
    ("trail_knee_change_top", -1): ("A trail knee that straightens lets the hips over-turn and lifts you up. Power leaks out the back.",
        [("Ball under the trail foot", "Put a golf ball under the outside of your trail foot. It keeps pressure on the inside and the knee flexed.", "3 x 10 swings"),
         ("Hold the flex", "Slow backswings watching the trail knee in a mirror. Its bend shouldn't change.", "10 reps")]),
    ("trail_knee_change_top", 1): ("Trail knee collapsing inward in the backswing kills the turn.",
        [("Hold the flex", "Slow backswings keeping the trail knee over the trail foot, not caving in.", "10 reps")]),
    ("early_extension", 1): ("Hips thrusting toward the ball pushes the arms out of the way. The usual results are blocks, hooks and thin or heel strikes.",
        [("Chair drill", "Set up with your backside touching the back of a chair. Swing and keep the lead glute on the chair through impact.", "3 x 10 half swings, then 10 full at 70%"),
         ("Stick behind the hips", "Same idea with an alignment stick in the ground behind your hips: don't move off it.", "10 swings")]),
    ("early_extension", -1): ("Hips moving away from the ball is unusual and often means falling back onto the heels.",
        [("Mid-foot pressure", "Make swings feeling pressure under the middle of each foot, finishing balanced.", "2 x 10")]),
    ("spine_change_impact", -1): ("Standing up through impact raises the club. Thin shots, and the face often stays open.",
        [("Chest down through the ball", "Half swings feeling your chest still points at the ball just after impact.", "3 x 10"),
         ("Fix early extension first", "If early extension is also high, it's usually the cause. Work the chair drill.", "")]),
    ("spine_change_impact", 1): ("Diving down through impact causes fat shots.",
        [("Chest-height check", "Half swings with a stick in the ground at your chest height at address. Don't move under it.", "3 x 10")]),
    ("head_rise_impact", 1): ("Head rising means the whole upper body is lifting out of posture.",
        [("Head under the stick", "Put an alignment stick in the ground at your forehead height at address, just in front. Swing without your head rising above it.", "3 x 10")]),
    ("head_rise_impact", -1): ("Head dropping a lot moves the low point and causes fat shots.",
        [("Stay level", "Half swings keeping your eye line level through impact.", "3 x 10")]),
    ("head_toward_ball_impact", 1): ("Head moving toward the ball means your weight is going to the toes.",
        [("Feet-together swings", "Half swings with feet together. Moving toward the ball makes you lose balance immediately.", "3 x 10")]),
    ("head_toward_ball_impact", -1): ("Head moving away from the ball means sitting back on the heels.",
        [("Mid-foot pressure", "Swings feeling pressure stay in the middle of the feet through the finish.", "2 x 10")]),
}


# One plain sentence about the golfer, for headlines. (metric, side) -> sentence
HEADLINES = {
    ("hip_bend", -1): "You stand too tall at address.",
    ("hip_bend", 1): "You bend over too far at address.",
    ("knee_bend", -1): "Your legs are too straight at address.",
    ("knee_bend", 1): "You squat too much at address.",
    ("hip_depth", -1): "Your hips aren't back far enough at address.",
    ("hip_depth", 1): "Your hips are pushed too far back at address.",
    ("chest_over_toes", -1): "Your chest sits behind your toes at address.",
    ("chest_over_toes", 1): "Your chest is too far out over your toes at address.",
    ("hand_reach", 1): "You reach for the ball at address.",
    ("hand_reach", -1): "Your hands are too close to your body at address.",
    ("hand_height", -1): "Your hands sit too low at address.",
    ("hand_height", 1): "Your hands sit too high at address.",
    ("spine_change_top", -1): "You stand up during your backswing.",
    ("spine_change_top", 1): "You bend over more during your backswing.",
    ("trail_elbow_top", 1): "Your trail elbow flies out at the top.",
    ("trail_elbow_top", -1): "Your trail elbow is pinned low at the top.",
    ("trail_knee_change_top", -1): "Your trail knee straightens in the backswing.",
    ("trail_knee_change_top", 1): "Your trail knee collapses in the backswing.",
    ("early_extension", 1): "Your hips thrust toward the ball through impact.",
    ("early_extension", -1): "Your hips move away from the ball through impact.",
    ("spine_change_impact", -1): "You stand up through impact.",
    ("spine_change_impact", 1): "You dive down through impact.",
    ("head_rise_impact", 1): "Your head rises through impact.",
    ("head_rise_impact", -1): "Your head drops through impact.",
    ("head_toward_ball_impact", 1): "Your head moves toward the ball through impact.",
    ("head_toward_ball_impact", -1): "Your head moves away from the ball through impact.",
    ("club_plane_back", 1): "Your club goes back too steep.",
    ("club_plane_back", -1): "Your club goes back too flat, behind you.",
    ("club_plane_down", 1): "Your club comes over the top on the way down.",
    ("club_plane_down", -1): "Your club gets stuck under the plane on the way down.",
}

# One-line feel cue and minutes per drill (drill name -> (cue, minutes))
CUES = {
    "Club-on-spine hinge": ("Hinge from the hips, not the waist.", 3),
    "Hang-and-grip": ("Grip exactly where your arms hang.", 2),
    "Athletic flex": ("Kneecaps over your shoelaces.", 2),
    "Wall touch setup": ("Backside just kisses the wall.", 3),
    "Shoulder plumb line": ("The hanging club points at your toes.", 2),
    "Let them hang": ("A hand's width between grip and thighs.", 3),
    "Stand closer": ("Half a step closer, then re-check the hang.", 2),
    "Grip at the belt": ("Grip end points at your belt buckle.", 2),
    "Trail glute on wall": ("Trail glute stays on the wall to the top.", 5),
    "Chest-down turns": ("Chest keeps pointing at the ground.", 3),
    "Towel under the arms": ("Keep the towel pinned in both armpits.", 5),
    "Elbow points down": ("Trail elbow points at the ground at the top.", 3),
    "Wide takeaway": ("Hands stay away from your chest going back.", 5),
    "Ball under the trail foot": ("Pressure stays on the inside of the trail foot.", 5),
    "Hold the flex": ("The trail knee's bend doesn't change.", 3),
    "Chair drill": ("Lead glute stays on the chair through impact.", 6),
    "Stick behind the hips": ("Don't move off the stick.", 4),
    "Mid-foot pressure": ("Pressure under the middle of each foot.", 4),
    "Chest down through the ball": ("Chest still points at the ball after impact.", 5),
    "Chest-height check": ("Don't move under the stick.", 5),
    "Head under the stick": ("Your head never rises above the stick.", 5),
    "Stay level": ("Eye line stays level through impact.", 5),
    "Feet-together swings": ("Stay balanced: any lurch means you moved.", 5),
}

# Body landmark each measurement is about (MediaPipe index, right-handed), to ring on the frame
JOINT = {
    "hip_bend": 24, "knee_bend": 26, "hip_depth": 24, "chest_over_toes": 12, "hand_reach": 16,
    "hand_height": 16, "spine_change_top": 12, "trail_elbow_top": 14, "trail_knee_change_top": 26,
    "early_extension": 24, "spine_change_impact": 12, "head_rise_impact": 0, "head_toward_ball_impact": 0,
    "club_plane_back": 16, "club_plane_down": 16,
}

FINISH_STEPS = [
    {"name": "Swings with the feel", "dose": "10 at 70%",
     "cue": "Make full swings slowly enough to feel the drill.",
     "how": "Hit 10 balls at about 70% speed, thinking only about the drill's feel. Ignore where the ball goes.",
     "minutes": 5},
    {"name": "Normal swings", "dose": "10 at full speed",
     "cue": "Swing normally and let the feel take over.",
     "how": "Hit 10 balls at your normal speed. Check whether the feel survives at full speed.",
     "minutes": 5},
]


def headline(m):
    """The one-line, second-person headline for a scored metric, e.g. "Your hips move toward the
    ball through impact." Falls back to the metric's issue text."""
    side = -1 if m["value"] < m["p15"] else 1
    return HEADLINES.get((m["key"], side), (m["issue"] or m["label"]).capitalize() + ".")


def practice_steps(key, side):
    """Drill steps (name, dose, cue, how, minutes) for a fault and its direction, then the
    finishing steps that take the feel to full speed."""
    _, drills = DRILLS.get((key, side), ("", []))
    steps = []
    for name, how, dose in drills:
        if name not in CUES:          # advice entries ("Fix early extension first") aren't drills
            continue
        cue, minutes = CUES[name]
        steps.append({"name": name, "dose": dose, "cue": cue, "how": how, "minutes": minutes})
    return steps + FINISH_STEPS


def build_plan(score):
    """Fix-first fault plus the second-worst ('up next'), each with headline and practice steps."""
    by_key = {m["key"]: m for m in score["metrics"]}
    ranked = [by_key[k] for k in score["ranked"]]
    if not ranked:
        return {"focus": None, "next": None,
                "message": "Every measurement is inside the pro range. Keep recording to track consistency."}

    def item(m):
        """Everything the app shows for one fault: headline, why it matters, drills, target."""
        side = -1 if m["value"] < m["p15"] else 1
        why, drills = DRILLS.get((m["key"], side), ("", []))
        steps = practice_steps(m["key"], side)
        return {"key": m["key"], "label": m["label"], "phase": m["phase"], "urgency": m["urgency"],
                "issue": m["issue"], "headline": headline(m), "why": why, "joint": JOINT[m["key"]],
                "drills": [{"name": n, "how": h, "dose": d} for n, h, d in drills],
                "steps": steps, "minutes": sum(x["minutes"] for x in steps),
                "target": f"urgency {TARGET} or lower: back inside the outer pro range",
                "check": "Re-record 10 swings after a week of practice and compare the session score."}

    return {"focus": item(ranked[0]), "next": item(ranked[1]) if len(ranked) > 1 else None,
            "schedule": "3 practice sessions a week, then record a new session."}
