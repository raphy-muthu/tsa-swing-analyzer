# Swing Analyzer

[![tests](https://github.com/raphy-muthu/tsa-swing-analyzer/actions/workflows/tests.yml/badge.svg)](https://github.com/raphy-muthu/tsa-swing-analyzer/actions/workflows/tests.yml)

A golf practice coach for your phone. Film one or two swings from behind at the driving range. The
app measures 13 body positions and your swing plane, compares them with 193 tour swings, picks the
one fault to fix first, and turns your bucket of balls into a coached session: warm-up, drills, a
check swing that re-measures the fault, then targets and holes.

![A range session plan](docs/screenshots/range.png)

## Why

Most golfers practice by hitting a bucket of balls with no plan. Swing apps can tell you what's
wrong, but they stop there. Swing Analyzer is built around the practice itself: one fault at a
time, drills that need only a club, balls, tees, your bag and a headcover, and a retest in the
middle of the session so you know whether the fix is working before you leave the range.

## How it fits the theme

TSA Software Development, 2026-27: software that improves how people learn, teach, practice, or develop skills.

| | In the app |
|---|---|
| **Learn** | A short tour with Dimple, the golf ball. Each new drill is taught once: why, what it looks like, how to do it. |
| **Teach** | A coach, parent or teammate opens a link, sees the scores and a stick figure, and sends back a drill and a note. |
| **Practice** | One bucket of balls becomes a session for one fault, from slow drills to full swings at targets. |
| **Develop** | A swing check in the middle and a retest next time show if the fix worked, and if it lasted. |

## What is new

- **It changes the plan while you practice.** One filmed swing mid-session decides if the rest of the bucket is
  targets or more drills.
- **It checks that the fix lasted.** The next session starts by measuring the last fault again.
- **It says how sure it is.** Every result has a confidence level and the reasons for it.
- **It can run with no server.** The analysis also runs inside the phone's browser (all but the swing plane), so the
  video never leaves the phone. Tests check that both versions give the same results.

## How it works

```mermaid
flowchart LR
    A[Phone: film 1-2 swings] -->|upload| B[Server<br/>server.py, routes/]
    B -->|runs| C[Engine: analyze.py]
    C --> D[Pose<br/>MediaPipe, 33 points/frame]
    D --> E[Phases<br/>address, takeaway, top, impact]
    E --> F[13 metrics + swing plane]
    F --> G[Score 1-10<br/>vs 193 tour swings]
    G --> H[Fix first]
    H --> I[Range session plan<br/>swing/range.py]
    I -->|blocks, drills| A
    A -->|check swing| J[checkin.py] --> I
```

1. **Pose.** MediaPipe finds 33 body points in every frame (`swing/pipeline.py`).
2. **Phases.** The hands trace the same shape in every swing: still, up to the top, a sharp drop
   into a V at impact, up again. The app finds address, takeaway, top and impact from that shape
   (`swing/phases.py`), and impact exactly from the sound of the ball on phone video (`swing/video.py`).
3. **Metrics.** 13 positions (hip bend, early extension, head movement...) in degrees or torso
   lengths, so any golfer at any camera distance compares directly (`swing/metrics.py`). The
   swing plane comes from finding the club shaft in the video (`swing/club.py`).
4. **Scores.** Each metric gets an urgency from 1 (like the pros) to 10 (far outside every pro),
   measured against the 2.5th-97.5th percentiles of 193 GolfDB tour swings (`swing/scoring.py`).
5. **Practice.** The worst fault becomes the session's focus. Its four-level drill ladder (Hold,
   Slow, 70%, Full) fills the bucket from easy to realistic (`swing/practice.py`, `swing/range.py`).
6. **Check swing.** One filmed swing mid-session re-measures the fault. Passed: on to targets and
   holes, and next time starts a level higher. Not yet: the rest of the bucket goes back to drills.
7. **Retest.** The next session's first swings measure that fault again, to see if the fix lasted
   (`swing/progress.py`). Progress shows every score since the work started.

Also in the app: a link that lets a coach see your scores and stick figure and send back a drill and a
note, a before-and-after card to share, tempo compared with tour players plus tones to swing to, and a
hands-free mode that counts your balls by sound and says your swing thought.

**Accuracy** (`python -m tools.reference.eval_phases`, on the half of GolfDB the settings were not tuned on):
impact within 5 frames of the labelled frame on 97% of swings, the top on 78%, and the same address
posture on 90%.

More detail: [requirements](docs/requirements.md) and [design decisions](docs/decisions.md).

## Screens

| Progress | Range | Drills | Drill | History |
|---|---|---|---|---|
| ![](docs/screenshots/progress.png) | ![](docs/screenshots/range.png) | ![](docs/screenshots/drills.png) | ![](docs/screenshots/drill.png) | ![](docs/screenshots/history.png) |

## Run it

Needs a Mac (or any computer with Python 3.12 and Node 18+). The phone connects to it over Wi-Fi.

```bash
git clone https://github.com/raphy-muthu/tsa-swing-analyzer.git
cd tsa-swing-analyzer
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cd web && npm install && npm run build && cd ..
bash app.sh
```

`app.sh` downloads the pose models the first time, starts the server and opens
http://localhost:5050. On a phone on the same Wi-Fi, open the `https://` address it prints. The
certificate is made by your own computer, so Safari warns once; the camera needs https.

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest              # 162 unit, API and whole-pipeline tests (add --cov for coverage: 86%)
ruff check . && ruff format --check .    # Python lint and format
(cd web && npm run lint && npm run format:check && npm test)   # web lint, format, engine tests
(cd web && npm run test:screens)         # opens every screen, plays a whole session, checks accessibility
python tests/make_clips.py    # once: builds the end-to-end test clips
python tests/e2e.py           # real swings through the real server, about 15 minutes
python -m tools.reference.eval_phases   # phase detection vs GolfDB labels (needs the GolfDB data)
```

GitHub Actions runs all of these except e2e.py, plus the web build, on every push and pull request
(`.github/workflows/tests.yml`). Setup, workflow and code rules for contributors: [CONTRIBUTING.md](CONTRIBUTING.md).

| File | What it covers |
|---|---|
| `tests/test_scoring.py` | the 1-10 scale, noise, ranking, style discount, optional club metrics |
| `tests/test_pipeline.py` | a real swing's saved pose: phases, scores, sound, left-handers, and both command-line tools |
| `tests/test_club.py` | finding the club in a drawn video where the right answer is known |
| `tests/test_style.py` | matching the golfer to similar pros, and moving the ranges |
| `web/src/screens/screens.test.jsx` | every screen, a whole range session, and the axe accessibility rules |
| `tests/test_phases.py` | phase detection on a synthetic swing with known frames |
| `tests/test_range.py` | buckets, session building, the check swing, passing rules, drill gear |
| `tests/test_plan.py` | the report drills use only common gear and each has a cue |
| `tests/test_progress.py` | the retest, trends, tempo, coach assignments, demo swings kept apart |
| `tests/test_api.py` | every screen's endpoint on a fresh install, bad input, path traversal |
| `tests/e2e.py` | left-handers, no sound, iPhone HEVC, portrait, 30 fps, two swings in a clip, no golfer, broken files |

## Code layout

```
swing/            the analysis engine (no web code)
  pipeline.py       video -> pose -> phases -> metrics -> photos, for one clip
  video.py          video and audio reading, impact from the ball's sound
  signals.py        hand height and speed, smoothed and size-normalized
  phases.py         address, takeaway, top, impact
  metrics.py        the 13 body measurements
  club.py           swing plane from the club shaft
  scoring.py        urgency 1-10 against the tour ranges, fix-first ranking
  style.py          finds the tour pros who swing like you
  confidence.py     high, medium or low confidence, and why
  plan.py           second-person headlines for each fault
  practice.py       fault families, drill ladders, drills
  content.py        drill text as shown in the app
  range.py          bucket -> session blocks, check-swing adapt, summary
  progress.py       the retest and the trend for each fault
  tempo.py          backswing-to-downswing ratio
  diagrams.py       right/wrong drill pictures drawn from the pro skeleton
analyze.py        analyze a session folder (run by the server)
checkin.py        score one check swing on one metric
server.py         web server: serves the app, mounts the API routes
routes/           API endpoints: sessions, uploads, drills, range, progress, models, common helpers
web/src/          the phone app (React + Vite)
  App.jsx           routes and tab bar
  screens/          Progress, Range, Drills, Session, History, Analysis, SwingCam, LiveCheck, About,
                    Share, Coach, Tempo
  Later.jsx         downloads a screen the first time it is opened
  kit.jsx           shared components
  photo.jsx         "you vs. a typical pro" photo overlay
  engine/, local/   the same analysis and API in JavaScript, for running with no computer
  rig.js            3D stage and stick figure for the Analysis tab's 3D view (three.js)
  livemetrics.js    the metrics, ported to JavaScript for the live camera check
data/             tour ranges and the median pro pose (reference data)
tools/reference/   rebuild the reference data from GolfDB (see CONTRIBUTING.md)
tests/            unit, API and end-to-end tests
docs/             requirements, design decisions, design prototypes, screenshots
```

## Credits

- **GolfDB** (McNally et al., "GolfDB: A Video Database for Golf Swing Sequencing", CVPR Workshops
  2019): the 193 tour swings every score is measured against. Included as a git submodule.
- **MediaPipe Pose Landmarker** (Google): body pose in every frame.
- Drill families follow the Titleist Performance Institute's swing characteristics where they exist.
