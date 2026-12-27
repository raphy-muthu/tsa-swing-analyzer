"""Drill text in the shape the app shows it (Drills UI handoff, Nov 14):

- steps: at most 3, one action each, about 12 words or fewer, starting with a verb.
- cue (the swing thought): 6 words or fewer, about the club, a prop or the target.
- COSTS: one line on what the fault costs you on the course, per (measurement, direction).

practice.py applies these on import, so every drill (and every copy in a plan) carries them.
"""

from collections.abc import Iterable

STEPS = {
    "club-on-the-hip-crease": [
        "Hold a club across the front of your hips.",
        "Push it back into your hip crease.",
        "Tip your chest forward until your arms hang. Hold 5 seconds.",
    ],
    "setup-reps": [
        "Tee a ball and walk in with your club.",
        "Sole the club flat behind the ball first.",
        "Settle your feet last, hold 3 seconds, step away.",
    ],
    "setup-then-hit": [
        "Do the setup-reps routine before every ball.",
        "Sole the club first, feet last.",
        "Hit at about 70%.",
    ],
    "new-target-every-ball": [
        "Pick 4 or 5 different targets.",
        "Switch target every ball.",
        "Do your full routine each time.",
    ],
    "hang-and-grip": [
        "Hinge into your setup with no club.",
        "Let your arms hang straight down.",
        "Grip the club right where your hands hang. Hold 5 seconds.",
    ],
    "tee-where-the-club-lands": [
        "Hang and grip as before.",
        "Lower the club straight down.",
        "Push a tee in where the clubhead lands. Set up to it.",
    ],
    "hang-then-hit": [
        "Tee the ball where the club landed.",
        "Hang and grip before every ball.",
        "Hit at about 70%.",
    ],
    "bag-on-the-trail-pocket": [
        "Stand your bag behind you, touching your trail back pocket.",
        "Turn slowly to the top.",
        "Hold 3 seconds with the pocket still on the bag.",
    ],
    "ball-under-the-trail-foot": [
        "Put a ball under the outside edge of your trail foot.",
        "Hit slow half swings.",
        "Keep the ball from rolling out.",
    ],
    "trail-pocket-feel-70-swings": [
        "Move the bag out of the way.",
        "Hit at about 70%.",
        "Turn the trail pocket back to where the bag was.",
    ],
    "headcover-at-the-top": [
        "Tuck a headcover or towel under your trail armpit.",
        "Swing slowly to the top.",
        "Hold 3 seconds without dropping it.",
    ],
    "headcover-half-swings": [
        "Keep the headcover under your trail armpit.",
        "Hit slow half swings.",
        "Don't let it drop before impact.",
    ],
    "headcover-feel-70-swings": [
        "Put the headcover away.",
        "Hit at about 70%.",
        "Swing with the same pinned feel.",
    ],
    "bag-at-impact": [
        "Stand your bag behind you, touching your back pockets.",
        "Move slowly from the top to impact.",
        "Hold 3 seconds with your lead pocket on the bag.",
    ],
    "bag-half-swings": [
        "Keep the bag behind you.",
        "Hit slow half swings.",
        "Brush the bag with your lead pocket through the ball.",
    ],
    "bag-feel-70-swings": [
        "Move the bag a step further back.",
        "Hit at about 70%.",
        "Turn your backside back to where the bag was.",
    ],
    "club-on-the-cap": [
        "Rest a club's grip end on your cap brim, head on the ground.",
        "Swing your lead arm slowly from the top to impact.",
        "Hold 3 seconds without pushing the grip.",
    ],
    "feet-together": [
        "Stand with your feet touching, ball in the middle.",
        "Hit slow half swings.",
        "Hold every finish for 3 seconds.",
    ],
    "watch-the-tee-70-swings": [
        "Tee the ball up.",
        "Hit at about 70%.",
        "Keep looking at the tee until the ball is gone.",
    ],
    "club-down-the-spine": [
        "Hold a club along your back: tailbone, shoulder blades, head.",
        "Hinge from the hips until your arms hang.",
        "Keep all three touches. Hold 5 seconds.",
    ],
    "hinge-first-then-soften": [
        "Stand with straight legs, club in hand.",
        "Hinge from the hips until the club touches the ground.",
        "Just unlock your knees. Hold 5 seconds.",
    ],
    "kneecaps-over-the-laces": [
        "Set up normally with a club.",
        "Look down at your feet.",
        "Flex until your kneecaps sit over your laces. Hold 5 seconds.",
    ],
    "club-across-the-shoulders": [
        "Hold a club across your shoulders, arms crossed over it.",
        "Turn slowly to the top.",
        "Hold 3 seconds and check where the club points.",
    ],
    "tall-turn-half-swings": [
        "Tee the ball up.",
        "Turn like the club-across-the-shoulders hold.",
        "Hit slow half swings.",
    ],
    "tall-turn-70-swings": [
        "Ball on the ground.",
        "Hit at about 70%.",
        "Keep your eyes level as you turn back.",
    ],
    "trail-knee-stays-put": [
        "Put a ball on the ground just outside your trail knee.",
        "Turn slowly to the top.",
        "Hold 3 seconds with the knee still over the ball.",
    ],
    "firm-trail-knee-half-swings": [
        "Tee the ball up.",
        "Hit slow half swings.",
        "Keep the trail knee's flex the same at the top.",
    ],
    "post-up-at-impact": [
        "Set up with a club, no ball.",
        "Move slowly from the top to impact.",
        "Straighten your lead leg. Hold 3 seconds.",
    ],
    "post-up-half-swings": [
        "Tee the ball up.",
        "Hit slow half swings.",
        "Finish standing tall on a straight lead leg.",
    ],
    "post-up-feel-70-swings": [
        "Ball on the ground.",
        "Hit at about 70%.",
        "Push up off your lead foot through the ball.",
    ],
    "finish-tall": [
        "Club in hand, no ball.",
        "Swing slowly to a full finish.",
        "Hold 5 seconds, belt buckle at the target.",
    ],
    "step-through-half-swings": [
        "Tee the ball up.",
        "Hit slow half swings.",
        "Step your trail foot toward the target right after impact.",
    ],
    "finish-tall-70-swings": [
        "Ball on the ground.",
        "Hit at about 70%.",
        "Hold a tall finish for 3 seconds.",
    ],
}

STEPS.update(
    {
        "grip-end-at-the-ball": [
            "Swing slowly to the top.",
            "Stop with your hands at hip height on the way down.",
            "Check the grip end points at the ball. Hold 3 seconds.",
        ],
        "headcover-outside-the-ball": [
            "Tee a ball.",
            "Set a headcover just past it, a few inches behind.",
            "Hit slow half swings without touching it.",
        ],
        "club-drops-behind-you-70-swings": [
            "Tee a ball, headcover away.",
            "Hit at about 70%.",
            "Let the club drop behind you first.",
        ],
        "headcover-inside-the-ball": [
            "Tee a ball.",
            "Set a headcover between you and the ball, a few inches behind.",
            "Hit slow half swings without touching it.",
        ],
        "hands-in-front-70-swings": [
            "Tee a ball.",
            "Hit at about 70%.",
            "Keep your hands in front of your chest starting down.",
        ],
        "grip-end-at-the-ball-going-back": [
            "Set up to a ball.",
            "Swing back until your hands reach your hip.",
            "Check the grip end points at the ball. Hold 3 seconds.",
        ],
        "roll-the-ball-back": [
            "Set a second ball behind the clubhead.",
            "Roll it straight back to start the swing.",
            "Slow half swings.",
        ],
        "headcover-behind-inside": [
            "Tee a ball.",
            "Set a headcover a foot behind it, just inside the line.",
            "Swing back over it, not into it.",
        ],
        "halfway-back-feel-70-swings": [
            "Tee a ball.",
            "Hit at about 70%.",
            "Grip end at the ball as your hands pass your hip.",
        ],
        "warm-up": [
            "Take a wedge or short iron.",
            "Start with half swings to a close target.",
            "Build to three-quarter swings.",
        ],
        "play-holes": [
            "Picture a course you know.",
            "Tee shot between two markers, then a flag.",
            "Full routine every shot.",
        ],
        "target-window": [
            "Pick a target and a window around it.",
            "Do your full routine every ball.",
            "Change clubs every 5 balls.",
        ],
    }
)

# Swing thoughts: 6 words or fewer, external (club, prop, ball, target).
CUES = {
    "setup-reps": "Club sole first, feet last.",
    "setup-then-hit": "Club sole first, every ball.",
    "hang-and-grip": "One hand between grip and thighs.",
    "tee-where-the-club-lands": "The clubhead picks the spot.",
    "bag-on-the-trail-pocket": "Trail pocket stays on the bag.",
    "ball-under-the-trail-foot": "Keep the ball pinned.",
    "trail-pocket-feel-70-swings": "Trail pocket back, not up.",
    "headcover-half-swings": "Keep the headcover pinned.",
    "headcover-feel-70-swings": "Club over the trail shoulder.",
    "bag-half-swings": "Lead pocket brushes the bag.",
    "bag-feel-70-swings": "Backside back to the bag.",
    "club-on-the-cap": "Cap stays under the grip.",
    "feet-together": "Hold every finish.",
    "watch-the-tee-70-swings": "See the tee after impact.",
    "club-across-the-shoulders": "Club points at the ball.",
    "trail-knee-stays-put": "Knee stays over the ball.",
    "firm-trail-knee-half-swings": "Pocket turns, knee stays.",
    "post-up-at-impact": "Push the ground away.",
    "post-up-half-swings": "Finish tall on the lead leg.",
    "post-up-feel-70-swings": "Up through the ball.",
    "finish-tall": "Belt buckle to the target.",
    "step-through-half-swings": "Walk after the ball.",
    "finish-tall-70-swings": "Hold it, facing the target.",
    "new-target-every-ball": "Commit to the target.",
    "grip-end-at-the-ball": "Grip end points at the ball.",
    "headcover-outside-the-ball": "Miss the headcover.",
    "club-drops-behind-you-70-swings": "Swing out to right field.",
    "headcover-inside-the-ball": "Miss the headcover.",
    "hands-in-front-70-swings": "Swing at the target.",
    "grip-end-at-the-ball-going-back": "Grip end points at the ball.",
    "roll-the-ball-back": "Roll the ball straight back.",
    "headcover-behind-inside": "Clubhead over the headcover.",
    "halfway-back-feel-70-swings": "Grip end at the ball.",
    "bag-at-impact": "Lead pocket into the bag.",
}

# What each fault costs on the course: the "Why" page of Learn.
COSTS = {
    ("hip_bend", -1): "Standing tall makes you stand up through the ball: thin shots and blocks.",
    ("hip_bend", 1): "Bending over too far makes it hard to turn: steep swings and fat shots.",
    ("knee_bend", -1): "Locked knees lock your hips, so you can't turn back fully.",
    ("knee_bend", 1): "Squatting sinks your weight into your heels and costs you speed.",
    ("hip_depth", -1): "Hips under you leave no room to turn: you stand up through the ball.",
    ("hip_depth", 1): "Hips too far back put you on your toes: balance goes and contact suffers.",
    (
        "chest_over_toes",
        -1,
    ): "Standing tall at address stands you up through the ball: thin shots and blocks.",
    ("chest_over_toes", 1): "Leaning out over your toes pulls you toward the ball: heel strikes and shanks.",
    ("hand_reach", 1): "Reaching for the ball pulls your weight onto your toes: heel strikes.",
    ("hand_reach", -1): "Crowded hands leave no room for the club to swing: toe strikes and pulls.",
    ("hand_height", -1): "Low hands tip the club toe-up: pulls and inconsistent strikes.",
    ("hand_height", 1): "High hands tip the club heel-up: pushes and thin shots.",
    (
        "spine_change_top",
        -1,
    ): "Standing up in the backswing means diving back down to find the ball: fat and thin.",
    ("spine_change_top", 1): "Dipping in the backswing means popping up to find the ball: thin and fat.",
    ("trail_elbow_top", 1): "A flying elbow puts the club across the line: slices and pulls.",
    ("trail_elbow_top", -1): "A pinned-low elbow is a style. Work on it only if your shots go left.",
    (
        "trail_knee_change_top",
        -1,
    ): "A straightening trail knee lets your hips spin: you lose your posture and power.",
    ("trail_knee_change_top", 1): "A collapsing trail knee lets you sway off the ball: fat shots.",
    ("early_extension", 1): "Hips moving in jam your arms: blocks and hooks.",
    ("early_extension", -1): "Hips moving back throw your weight back: thin shots and weak contact.",
    ("spine_change_impact", -1): "Standing up through impact pulls the club up: thin shots and blocks.",
    ("spine_change_impact", 1): "Diving down through impact drives the club into the ground: fat shots.",
    ("head_rise_impact", 1): "A rising head lifts the club: thin and topped shots.",
    ("head_rise_impact", -1): "A dropping head drives the club down: fat shots.",
    (
        "head_toward_ball_impact",
        1,
    ): "Your head moving toward the ball moves the low point: shanks and heel strikes.",
    ("head_toward_ball_impact", -1): "Your head moving away pulls the club off the ball: toe strikes.",
    ("club_plane_down", 1): "A club that comes over the top cuts across the ball: pulls and slices.",
    ("club_plane_down", -1): "A club stuck under the plane swings out to the right: pushes and hooks.",
    ("club_plane_back", 1): "A club picked up steeply going back tends to come down steep: pulls and slices.",
    (
        "club_plane_back",
        -1,
    ): "A club whipped behind you going back has to be rerouted: over the top or stuck.",
}


def apply(drills: Iterable[dict]) -> None:
    """Attach steps and the short cue to every drill dict (in place)."""
    for d in drills:
        if d["id"] in STEPS:
            d["steps"] = STEPS[d["id"]]
        if d["id"] in CUES:
            d["cue"] = CUES[d["id"]]
        if d["id"] in SHORT_STEPS:
            d["short_steps"] = SHORT_STEPS[d["id"]]


# One line on what the typical pro does, per measurement (the compact You vs. Pro card).
PRO_LINE = {
    "hip_bend": "Pros tip their chest over from the hips.",
    "knee_bend": "Pros keep their knees just soft.",
    "hip_depth": "Pros push their hips back over their heels.",
    "chest_over_toes": "Pros' chest is over their toes.",
    "hand_reach": "Pros' hands hang just under their shoulders.",
    "hand_height": "Pros' hands sit just below their hips.",
    "spine_change_top": "Pros keep their spine angle to the top.",
    "trail_elbow_top": "Pros' trail elbow stays in front of them.",
    "trail_knee_change_top": "Pros keep the trail knee's flex.",
    "early_extension": "Pros' hips stay back through impact.",
    "spine_change_impact": "Pros keep their spine angle through impact.",
    "head_rise_impact": "Pros' head stays level or drops slightly through impact.",
    "head_toward_ball_impact": "Pros' head stays put through impact.",
    "club_plane_back": "Pros' grip end points at the ball halfway back.",
    "club_plane_down": "Pros' grip end points at the ball halfway down.",
}


# Why each position matters, whichever way you miss it (the Compare view on the Analysis tab). COSTS says
# what missing it in one direction does to your shots.
WHY = {
    "hip_bend": "Tipping from the hips lets your arms hang and your shoulders turn around your spine.",
    "knee_bend": "Soft knees keep you balanced and let your hips turn.",
    "hip_depth": "Hips back over your heels balance your chest and leave your arms room to swing.",
    "chest_over_toes": "With your chest over your toes you're balanced, and your arms can hang straight down.",
    "hand_reach": "Where your hands hang sets how far you stand from the ball, and so where the face meets it.",
    "hand_height": "Hand height sets how the club sits on the ground, which affects where the ball starts.",
    "spine_change_top": "Keep your angle going back and the club can return to the ball without a fix on the way down.",
    "trail_elbow_top": "Your trail elbow steers the club at the top. In front of you, it lets the club drop into line.",
    "trail_knee_change_top": "A flexed trail knee gives you something steady to turn against.",
    "early_extension": "Your hips make room for your arms. Keep that room and the club can swing through freely.",
    "spine_change_impact": "Your spine angle sets your distance from the ball. Keep it and the club bottoms out in the same place.",
    "head_rise_impact": "Your head moves with your chest. When it holds its height, the bottom of your swing stays put.",
    "head_toward_ball_impact": "A steady head keeps you the same distance from the ball, so you can find the middle of the face.",
    "club_plane_back": "A club that goes back on plane can come down the same way, with nothing to fix.",
    "club_plane_down": "The angle the club comes down on sets its path through the ball, and so where the ball goes.",
}


# ---------------------------------------------------------------- Daylight UI (Dec 1): short copy
# The fault as a short coach phrase (titles on Progress, Fault page, Learn, 3D), per (metric, side).
SHORT = {
    ("hip_bend", -1): "You stand too tall",
    ("hip_bend", 1): "You bend over too far",
    ("knee_bend", -1): "Legs too straight",
    ("knee_bend", 1): "You squat too much",
    ("hip_depth", -1): "Hips under you",
    ("hip_depth", 1): "Hips pushed too far back",
    ("chest_over_toes", -1): "Chest behind the toes",
    ("chest_over_toes", 1): "Chest out over the toes",
    ("hand_reach", 1): "Hands reach for the ball",
    ("hand_reach", -1): "Hands crowd your body",
    ("hand_height", -1): "Hands sit too low",
    ("hand_height", 1): "Hands sit too high",
    ("spine_change_top", -1): "You stand up going back",
    ("spine_change_top", 1): "You dip going back",
    ("trail_elbow_top", 1): "Trail elbow flies out",
    ("trail_elbow_top", -1): "Trail elbow pinned low",
    ("trail_knee_change_top", -1): "Trail knee straightens",
    ("trail_knee_change_top", 1): "Trail knee collapses",
    ("early_extension", 1): "Hips push toward the ball",
    ("early_extension", -1): "Hips back off the ball",
    ("spine_change_impact", -1): "You stand up through impact",
    ("spine_change_impact", 1): "You dive through impact",
    ("head_rise_impact", 1): "Head rises through impact",
    ("head_rise_impact", -1): "Head drops through impact",
    ("head_toward_ball_impact", 1): "Head moves toward the ball",
    ("head_toward_ball_impact", -1): "Head moves away from the ball",
    ("club_plane_down", 1): "Club comes over the top",
    ("club_plane_down", -1): "Club stuck under the plane",
    ("club_plane_back", 1): "Club goes back too steep",
    ("club_plane_back", -1): "Club goes back too flat",
}

# The session goal: what to do instead (Session plan title).
GOAL = {
    ("hip_bend", -1): "Tip over from the hips",
    ("hip_bend", 1): "Stand a little taller",
    ("knee_bend", -1): "Soften your knees",
    ("knee_bend", 1): "Stand up out of the squat",
    ("hip_depth", -1): "Push your hips back",
    ("hip_depth", 1): "Bring your hips under you",
    ("chest_over_toes", -1): "Chest over your toes",
    ("chest_over_toes", 1): "Chest back over your toes",
    ("hand_reach", 1): "Let your arms hang",
    ("hand_reach", -1): "Give your hands room",
    ("hand_height", -1): "Raise your hands a touch",
    ("hand_height", 1): "Let your hands drop",
    ("spine_change_top", -1): "Keep your height going back",
    ("spine_change_top", 1): "Turn level going back",
    ("trail_elbow_top", 1): "Keep the trail elbow in",
    ("trail_elbow_top", -1): "Let the trail elbow work up",
    ("trail_knee_change_top", -1): "Keep the trail knee flexed",
    ("trail_knee_change_top", 1): "Keep the trail knee firm",
    ("early_extension", 1): "Keep your hips back",
    ("early_extension", -1): "Keep your hips in posture",
    ("spine_change_impact", -1): "Stay in your posture",
    ("spine_change_impact", 1): "Stay tall through the ball",
    ("head_rise_impact", 1): "Keep your head level",
    ("head_rise_impact", -1): "Keep your height",
    ("head_toward_ball_impact", 1): "Keep your head back",
    ("head_toward_ball_impact", -1): "Keep your head over the ball",
    ("club_plane_down", 1): "Drop the club behind you",
    ("club_plane_down", -1): "Bring the club in front of you",
    ("club_plane_back", 1): "Take it back on plane",
    ("club_plane_back", -1): "Take it back on plane",
}

# What the fault causes on the course: one or two tags.
CAUSES = {
    ("hip_bend", -1): ["Thins", "Blocks"],
    ("hip_bend", 1): ["Fat shots", "Steep"],
    ("knee_bend", -1): ["Short turn"],
    ("knee_bend", 1): ["Lost speed"],
    ("hip_depth", -1): ["Standing up"],
    ("hip_depth", 1): ["Balance", "Thins"],
    ("chest_over_toes", -1): ["Thins", "Blocks"],
    ("chest_over_toes", 1): ["Heel strikes", "Shanks"],
    ("hand_reach", 1): ["Heel strikes"],
    ("hand_reach", -1): ["Toe strikes", "Pulls"],
    ("hand_height", -1): ["Pulls"],
    ("hand_height", 1): ["Pushes", "Thins"],
    ("spine_change_top", -1): ["Fat", "Thin"],
    ("spine_change_top", 1): ["Thin", "Fat"],
    ("trail_elbow_top", 1): ["Slices", "Pulls"],
    ("trail_elbow_top", -1): ["Hooks"],
    ("trail_knee_change_top", -1): ["Lost power"],
    ("trail_knee_change_top", 1): ["Sway", "Fat shots"],
    ("early_extension", 1): ["Blocks", "Hooks"],
    ("early_extension", -1): ["Thins", "Weak contact"],
    ("spine_change_impact", -1): ["Thins", "Blocks"],
    ("spine_change_impact", 1): ["Fat shots"],
    ("head_rise_impact", 1): ["Thins", "Tops"],
    ("head_rise_impact", -1): ["Fat shots"],
    ("head_toward_ball_impact", 1): ["Shanks", "Heel strikes"],
    ("head_toward_ball_impact", -1): ["Toe strikes"],
    ("club_plane_down", 1): ["Pulls", "Slices"],
    ("club_plane_down", -1): ["Pushes", "Hooks"],
    ("club_plane_back", 1): ["Pulls", "Slices"],
    ("club_plane_back", -1): ["Pushes", "Hooks"],
}

# Swing check result lines, per metric: (passed, not yet).
CHECK_LINES = {
    "early_extension": (
        "Your hips stayed back through impact, like the pros.",
        "Your hips still move toward the ball, but less than before.",
    ),
    "spine_change_impact": (
        "You kept your posture through impact.",
        "Your posture still changes through impact.",
    ),
    "head_rise_impact": ("Your head stayed level through impact.", "Your head still moves through impact."),
    "head_toward_ball_impact": (
        "Your head stayed back through impact.",
        "Your head still moves toward the ball.",
    ),
    "spine_change_top": ("You kept your height to the top.", "Your height still changes going back."),
    "trail_elbow_top": (
        "Your trail elbow stayed in front of you.",
        "Your trail elbow still works out of place.",
    ),
    "trail_knee_change_top": ("Your trail knee kept its flex.", "Your trail knee still changes going back."),
    "club_plane_down": (
        "Your club came down on plane, like the pros.",
        "Your club is still off plane coming down, but closer.",
    ),
    "club_plane_back": (
        "Your club went back on plane.",
        "Your club is still off plane going back, but closer.",
    ),
}
SETUP_LINES = ("Your setup matched the pros.", "Your setup is closer, but not there yet.")

# Three short steps (about 4 words each) for the Learn, Do and Drill detail tiles.
SHORT_STEPS = {
    "club-on-the-hip-crease": ["Club across your hips", "Push into the crease", "Tip over, hold 5 s"],
    "setup-reps": ["Tee a ball", "Sole the club first", "Feet last, hold 3 s"],
    "setup-then-hit": ["Setup routine", "Club first, feet last", "Hit at 70%"],
    "new-target-every-ball": ["Pick 4 or 5 targets", "New target every ball", "Full routine"],
    "hang-and-grip": ["Hinge, no club", "Let your arms hang", "Grip there, hold 5 s"],
    "tee-where-the-club-lands": ["Hang and grip", "Lower the club", "Tee where it lands"],
    "hang-then-hit": ["Tee where it landed", "Hang and grip", "Hit at 70%"],
    "bag-on-the-trail-pocket": ["Bag on trail pocket", "Turn slowly to the top", "Hold 3 seconds"],
    "ball-under-the-trail-foot": ["Ball under trail foot", "Slow half swings", "Keep it pinned"],
    "trail-pocket-feel-70-swings": ["Bag out of the way", "Hit at 70%", "Pocket back, not up"],
    "headcover-at-the-top": ["Headcover under armpit", "Slow to the top", "Hold 3 seconds"],
    "headcover-half-swings": ["Headcover under armpit", "Slow half swings", "Keep it pinned"],
    "headcover-feel-70-swings": ["Headcover away", "Hit at 70%", "Same pinned feel"],
    "bag-at-impact": ["Bag behind you", "Slow to impact", "Hold 3 seconds"],
    "bag-half-swings": ["Bag behind you", "Slow half swings", "Brush the bag"],
    "bag-feel-70-swings": ["Bag a step back", "Hit at 70%", "Backside to the bag"],
    "club-on-the-cap": ["Grip on your cap", "Slow to impact", "Hold 3 seconds"],
    "feet-together": ["Feet together", "Slow half swings", "Hold every finish"],
    "watch-the-tee-70-swings": ["Tee it up", "Hit at 70%", "Watch the tee"],
    "club-down-the-spine": ["Club along your back", "Hinge from the hips", "Hold 5 seconds"],
    "hinge-first-then-soften": ["Straight legs", "Hinge to the ground", "Unlock knees, hold"],
    "kneecaps-over-the-laces": ["Set up normally", "Look at your feet", "Knees over laces"],
    "club-across-the-shoulders": ["Club across shoulders", "Turn slowly to the top", "Hold 3 seconds"],
    "tall-turn-half-swings": ["Tee it up", "Turn tall", "Slow half swings"],
    "tall-turn-70-swings": ["Ball on the ground", "Hit at 70%", "Eyes level"],
    "trail-knee-stays-put": ["Ball by trail knee", "Turn slowly to the top", "Hold 3 seconds"],
    "firm-trail-knee-half-swings": ["Tee it up", "Slow half swings", "Knee stays flexed"],
    "post-up-at-impact": ["Club, no ball", "Slow to impact", "Straighten, hold 3 s"],
    "post-up-half-swings": ["Tee it up", "Slow half swings", "Finish tall"],
    "post-up-feel-70-swings": ["Ball on the ground", "Hit at 70%", "Push up off the lead foot"],
    "finish-tall": ["Club, no ball", "Slow to a finish", "Hold 5 seconds"],
    "step-through-half-swings": ["Tee it up", "Slow half swings", "Step through"],
    "finish-tall-70-swings": ["Ball on the ground", "Hit at 70%", "Hold a tall finish"],
    "grip-end-at-the-ball": ["Slow to the top", "Hands to hip height", "Grip end at the ball"],
    "headcover-outside-the-ball": ["Tee a ball", "Headcover past it", "Miss it, half swings"],
    "club-drops-behind-you-70-swings": ["Tee a ball", "Hit at 70%", "Club drops first"],
    "headcover-inside-the-ball": ["Tee a ball", "Headcover inside it", "Miss it, half swings"],
    "hands-in-front-70-swings": ["Tee a ball", "Hit at 70%", "Hands in front"],
    "grip-end-at-the-ball-going-back": ["Set up", "Back to hip height", "Grip end at the ball"],
    "roll-the-ball-back": ["Ball behind clubhead", "Roll it straight back", "Slow half swings"],
    "headcover-behind-inside": ["Tee a ball", "Headcover behind, inside", "Swing back over it"],
    "halfway-back-feel-70-swings": ["Tee a ball", "Hit at 70%", "Grip end at the ball"],
    "warm-up": ["Wedge or short iron", "Half swings", "Build to 3/4"],
    "play-holes": ["Picture a course", "Fairway, then green", "Full routine"],
    "target-window": ["Pick a window", "Full routine", "Change clubs every 5"],
}


def coach(key: str, side: int) -> dict:
    """Short copy for one measurement in one direction (side 0 = in the pro range: no fault, cost or goal)."""
    return {
        "short": SHORT.get((key, side)),
        "goal": GOAL.get((key, side)),
        "causes": CAUSES.get((key, side), []),
        "cost": COSTS.get((key, side)),
        "pro_line": PRO_LINE.get(key),
        "why": WHY.get(key),
    }
