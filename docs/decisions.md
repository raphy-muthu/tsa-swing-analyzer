# Design decisions

Why the app works the way it does, including what was tried and dropped. Newest last.

## Measuring the swing

**Down-the-line camera only.** One angle keeps filming simple for any golfer (prop the phone behind
you on the target line) and matches the reference data: GolfDB's down-the-line swings. Face-on
would need a second reference set and a second filming step.

**MediaPipe pose, heavy model, on the computer.** It runs without a GPU and gives 33 body points
per frame. Analysis uses the heavy (most accurate) model and runs on the Mac, not the phone, so
analysis quality doesn't depend on the phone.

**Phases from the hands alone.** Hand height over a swing always has the same shape: flat, rise,
peak, sharp drop into a V, rise. Impact is the deepest point of the V, the top is the end of the
peak, takeaway is when hand speed passes 15% of its backswing peak, and address is the stillest
stretch before that. Settings were tuned on half of GolfDB and checked on the other half
(`tools/reference/eval_phases.py`): on the held-out half, impact is within 5 frames 97% of the time, the top 78%,
and the address frame has the same posture 90% of the time.

**Impact by sound on phone video.** GolfDB's slow-motion TV footage has no reliable sound, so
there the hands' low point (+3 frames) is used. Phone video has the click of the ball, which is
exact. Range mode finds impact by sound first and runs pose only around it.

**One pose pass.** The pose model is nearly all of the analysis time and it gives the 2D points and the 3D
body together, so one pass feeds both the scores and the 3D view. It uses one processor core, so two
swings are read at the same time. On an M2 Mac: about 32 s for one swing, 44 s for two.

**Every frame only where it's fast.** In range mode, 120 and 240 fps clips read every other frame, then
every frame of the downswing (half a second before the impact sound). On 36 tour swings, 99% of scores stayed within 1
of reading everything, and the overall score always did. The top fault matched on 81%; the rest were near ties
(moving the key frames by one frame changes about as many).

**Not the GPU.** It tracks about 9 times faster, but on 110 tour swings it changed the top fault on 45%, even with
the pro ranges rebuilt to match, and twice it put the body in the wrong place at a scored position.

**Sizes in torso lengths.** Every distance is divided by the shoulder-to-hip length, so a tall
golfer far from the camera and a short golfer close to it compare directly.

**Swing plane from the video, no extra model (Dec 3).** With the hands at hip height going back
and coming down, the angle between the shaft and the hands-to-ball line says steep (+, over the
top) or flat (-, stuck). The shaft is found as the thin line coming out of the hands that also
moved compared with the background. Tracking the club with SAM 2 was tried first; it was too slow
and lost the thin shaft. The plane is left out when the club can't be seen (about 1 swing in 3
going back, 1 in 4 coming down) rather than guessed.

## Scoring

**1-10 against tour percentiles.** 1-3 inside the middle 70% of pros, 3-6 among the outer pros,
6-10 beyond nearly all of them. A number golfers already understand ("lower is better") and that
means the same thing for every measurement.

**Noise subtracted first.** Each measurement has a noise value in `data/ranges.json` (how far one
reading can be off from frame to frame). It's taken off before scoring, so pose jitter alone can't
raise a score.

**Worst, not average.** A phase's score is its worst measurement, and the swing's score is its
worst phase. One bad fault is the thing to fix; averaging would hide it.

**Style isn't a fault.** A pinned-low trail elbow isn't on TPI's list of swing faults, and a flying
elbow is "not necessarily a fault." Their urgency still shows honestly, but they're ranked lower
when choosing what to fix.

**Re-score on every read.** Measurements are stored; scores are recomputed each time a screen
loads. Scoring improvements apply to old sessions without re-analyzing video.

## Practice

**Fix one thing.** The top fault at 4 or above is the session's focus. If the evidence is thin (a
single swing at 4, or two swings that disagree) the app says so in one line and coaches it anyway:
the check swing will tell. Only when nothing is above 3 does the session become a target session.

**A ladder per fault: Hold, Slow, 70%, Full.** Severe faults (7+) start at Hold, others at Slow. A
session climbs from easy and blocked to realistic and random (warm-up, drill, feel, check swing,
new target every ball, play holes), following the practice research on blocked vs. random
practice and the challenge point.

**The check swing is the retest.** One filmed swing mid-session re-measures the focus. Passed:
the rest of the bucket goes to targets and holes, and next time the ladder starts a level higher.
Not yet: the rest of the bucket goes back to drill and feel work, so the last balls aren't spent
grooving the old move.

**No per-ball logging.** Each drill's prop (bag, headcover, tee) gives its own feedback. One
optional "How did that feel?" per block is the only input during a session.

**Common gear only.** Drills use a club, balls, tees, the golf bag, a headcover or towel, and a
phone. No alignment sticks, walls or chairs, so any golfer can do every drill.

**Learn once.** The first time a drill appears the app teaches it in four pages. After that it
shows only the swing thought (cues of six words or fewer, pointing at the club or a prop, not a
body part).

## Visuals

**The club in 3D is a model, not a measurement.** One camera can't see how far a club points away from it, but
a club has a fixed length and only turns one way in each part of the swing, so its visible length gives the
angle. The typical pro's club pools shaft sightings from 193 tour swings. At the top and the finish few of
those show the shaft, so the angle there was read by eye from 24 of them. A golfer gets the pro's club in their
own hands, with its slope corrected wherever their own shaft shows. When it turns is still the pro's timing, so
it can be a few frames off in the downswing. It is never used for scores.

**The lines on the video replay reuse the saved pose.** Analyzing a swing already saves the body in every frame it
read, so the replay draws that and older swings get lines too. The live numbers come from the same points and the
same formulas as the scores, so at setup, the top and impact they match the list below the video. They are not
colored good or bad: the tour ranges only exist at those three moments. The tracker smooths fast movement, so the arms trail
the real hands by a few frames in the backswing and downswing; the lines are not shifted to hide that.

**From pose data, not filmed demos.** The "You vs. a typical pro" photo overlay and the right/wrong
drill diagrams are drawn from the median pro skeleton (`data/pro_pose.json`). Every drill gets a
picture without filming 33 demos.

## Comparing with pros

**Real pros stay on the computer.** Compare can show a real pro next to you, from the GolfDB clips. That is
other people's video, so the photos are built locally (`tools/reference/build_pro_photos.py`) and are not in git;
without them the app draws the typical pro. It only offers matched pros who are inside the pro range for the
measurement on screen, so a pro's own quirk is never the example.

**A club reading must agree with its photo.** The club plane comes from the frames around the checkpoint. If the
club found in the checkpoint's own frame is more than 8 degrees away, the number is left out of the scores. That
happens on 7 of 269 tour readings.

**Style matching and 3D run in the browser. Club tracking does not.** The browser version now builds the 3D body, shows
the 3D view and finds the 5 most similar pros, so both versions judge a swing against the same ranges. Finding the
club shaft (`swing/club.py`) stays in the computer version: it searches many full-size frames with OpenCV. Swing plane
is an optional measurement, so nothing else depends on it. In the browser's 3D view the club is the typical pro's.

## How sure is a result

**Every result has a label: high, medium or low confidence.** It drops for reasons the app can check: the camera was
not straight behind the hands, there was no ball sound, the frame rate was low, the golfer was small in the picture,
the body was hidden in some frames, or two swings did not show the same fault. The camera limits (20 and 30 degrees) come from turning a pro's 3D setup and watching when the
measurements move. They are rules of thumb, not a measured error rate, and the label says why it dropped.

**The camera check gives advice. It rarely blocks.** Before filming, the app says to step back, move, or hold the
phone still. It only stops a recording when the head or feet are out of the picture, because then there is
nothing to measure.

**The pros all hit driver.** With a shorter club a golfer bends more and stands closer, so a setup fault can be false.
The range session asks for the club and adds a warning when a setup fault was filmed with another club. There are no
tour ranges for other clubs.

## Learning that lasts

**The next session starts with a retest.** A fix that works during practice is often gone a week later, so the opening
swings of each session measure the last fault again, before any drill. "Held" means the score is 3 or lower, or at least 2
better than when the work started. Held: the app moves on and that fault's ladder goes up a level. Slipped after a
passed check: that fault is the focus again. Setup faults are only retested with the same club, because setup changes with the club.

**The trend says "while", not "because".** The progress line shows the score and the drills practiced in that time. One
golfer's scores can't prove which drill did it.

**A passed swing check counts as progress.** The check swing is the newest measurement of the fault, so Progress
uses it. Before, the score went back to the opening swing's.

**A coach needs only a link.** The scores, three stick figures and the drills done are packed into the link itself, so
there is no server, account or upload. The coach's drill and note come back the same way. The part of the address
after # is not sent to the web server. Anyone with the link can open it, and the app says so. Everything in a link is
checked when it is opened, and a note is shown as plain text.

## Tempo and sound

**Tempo is a guide, not a score.** The tour ratio comes from the frames people labelled in GolfDB (middle 3.4 to 1,
most between 2.9 and 4.4). The app finds the start of the swing in its own way, a little later than those labels, so the
two can't be compared exactly. The app only says something when a swing is well outside the range.

**The ball counter is a helper.** It listens for a short, sharp, loud click. Other golfers' shots sound the same, so it starts
on "near only" and the +1 and -1 buttons are always there. It pauses while the app talks. It was tested with
made-up sounds, not yet at a range.

## The app

**Demo swings go through the real analysis.** A demo is a video that the app reads like any other, not a saved
result, so a judge sees the real thing. It leaves Progress as soon as the golfer adds a swing of their own.

**A landing page for the first visit.** A new browser opens on a page that says what the app does, what you need and
what it can't do. After that the address opens the app.

**Phone web app served by the Mac.** No app store, works on any phone. The camera needs https, so
the server makes a self-signed certificate for the Mac's Wi-Fi address.

**Engine, server and app are separate.** The app only talks to `/api`; the engine runs as a
separate process per analysis. The engine can change without touching the app.

**Design in Claude Design first.** Screens were designed as HTML prototypes (`docs/design/`)
before being built, then tested on a phone in Safari.

**Swings can be added without a range session.** Add a swing (Analysis and Progress tabs) runs the same analysis
with no bucket and no plan. It counts toward Progress like a range swing. The app follows one golfer, whoever is
using it, so it never asks whose swing it is.

**Screens are downloaded when they are opened.** The first visit used to download everything, 926 kB, mostly the 3D
library. Now it is about 370 kB (120 kB compressed). Analysis, Drills and Add a swing are fetched in the background
a moment later, so a weak signal at the range doesn't stop them from opening. 3D is fetched only when someone opens it.

**Text colours are checked against WCAG AA.** The flag yellow is fine for shapes but can't be read as text on white, so
labels use a darker gold.

## Dropped

- **10-swing Full analysis** (removed Dec 2): range sessions with 1-2 swings became the only way to film.
- **The old Practice tab and check-ins** (removed Dec 6): replaced by range sessions and the check swing.
- **SAM 2 club tracking**: too slow and lost the shaft (see Swing plane above).
