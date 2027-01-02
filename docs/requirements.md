# Requirements

## The problem

Most golfers practice by hitting a bucket of balls with no plan. They don't know which fault
matters most, they work on several at once, and nothing tells them whether a fix is working.
Lessons cost money and don't come to the range with you. Swing apps that score your swing stop
at "here's what's wrong." They don't turn that into practice.

Theme (TSA Software Development 2026-27): software that improves how people learn or practice a skill.

## Who it's for

Any golfer at a driving range with a phone, from beginners to single-digit handicaps. They have
a club, balls, tees, their golf bag, a headcover or towel, and a phone. Nothing else is assumed:
no alignment sticks, no launch monitor, no coach.

## What it must do

| # | Requirement | How it's checked |
|---|---|---|
| R1 | Measure a swing from 1-2 phone videos filmed from behind (down the line). | e2e.py runs real swings end to end |
| R2 | Find address, takeaway, top and impact in the video without any tapping or trimming. | tools/reference/eval_phases.py vs GolfDB labels; test_phases.py |
| R3 | Measure 13 body positions plus swing plane (when the club is visible) in units that don't depend on the golfer's size or camera distance. | metrics in torso lengths and degrees; test_phases.py checks the scale |
| R4 | Score each measurement 1-10 against 193 tour swings, so 1-3 means "like the pros." | test_scoring.py |
| R5 | Pick the one fault to fix first, and say so when the evidence is thin instead of refusing. | test_range.py (choosing the focus) |
| R6 | Turn a bucket of balls into a full session: warm-up, drills, a check swing, targets, holes, with every ball assigned. | test_range.py (every ball used exactly once) |
| R7 | Re-measure the fault with a check swing mid-session and change the rest of the session if it isn't fixed yet. | test_range.py (adapt); e2e.py part D |
| R8 | Teach each drill once (why, what it looks like, how, how you know), then show only the swing thought after that. | /api/drills/{id}/seen; test_api.py |
| R9 | Drills use only common range gear. | test_range.py checks every drill's gear |
| R10 | Remember where each fault's drill ladder stands, so the next session starts at the right level. | range_finish in routes/range.py |
| R11 | Show progress over time and every past session. | Progress tab, Swing history |
| R12 | Say how sure each result is, and what to change next time. | test_confidence.py; confidence.test.js |
| R13 | Check the camera position before the golfer films. | camcheck.test.js |
| R14 | Let someone try the app with no video of their own, without mixing the demo into their progress. | test_api.py; server.test.js |
| R15 | Retest the last fault at the start of the next session, and say if the fix held or slipped. | test_progress.py; progress.test.js |
| R16 | Show the score of each fault worked on over time, filmed swings and swing checks together. | test_progress.py; progress.test.js |
| R17 | Let a coach see a swing and assign a drill through a link, with no account and no photo or video in the link. | coachlink.test.js; test_progress.py |
| R18 | Compare tempo with tour players and give tones to swing to, without changing the scores. | test_progress.py; progress.test.js |
| R19 | Count balls by sound and say the swing thought, with +1 and -1 buttons that always work. | strikes.test.js (made-up sounds only) |
| R20 | Say what went wrong with a video in words the golfer can act on. | readError.test.js |
| R21 | Work with a screen reader and a keyboard on every screen. | screens.test.jsx (axe rules); contrast checked in a browser |
| R22 | Open quickly on a phone: download the 3D view and the less used screens only when they are opened. | screens.test.jsx; build size |

## How well it must do it

- **Works on a phone at the range.** One-handed, readable in sunlight (black on white on the Do screen),
  survives the phone locking (the session state lives on the server).
- **Fast enough to use between shots.** Under a minute per swing in range mode (impact by sound,
  pose only around it).
- **Honest scores.** Measurement noise is subtracted before scoring, a swing style that isn't a fault
  (a pinned-low trail elbow) isn't ranked as one, and the check swing is the real retest.
- **Private.** Video stays on the golfer's own computer. Nothing is uploaded anywhere else. The golfer can choose to
  send a link with scores and a stick figure, or a picture card; the photo is off unless they turn it on. Sound for
  the ball counter is listened to and never saved.
- **Survives bad input.** No golfer in frame, no sound, wrong format, a left-hander, portrait video,
  two swings in one clip: each gives a clear message or still works (e2e.py part E and the swing scenarios).

## Out of scope (for now)

- Face-on camera angle. Down the line only.
- Club path, face angle and ball flight. These would come from a launch monitor (analyze.py can read a
  Garmin R50 / GSPro CSV next to the clips, but it isn't used for scoring).
- Club head speed.
- Logging how each ball went. The counter only counts them. The drill's prop gives the feedback; the check swing is the measurement.
- Swing plane in the browser version. Finding the club shaft needs the computer version.
- Working with no internet. The browser version downloads the pose model.
