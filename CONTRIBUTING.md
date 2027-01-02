# Contributing

How to set up, run, change and test Swing Analyzer. For what the app does and why, read
[README.md](README.md), [docs/requirements.md](docs/requirements.md) and
[docs/decisions.md](docs/decisions.md) first.

## Rules for every change

- **Common gear only.** The app is for any golfer. A drill may use a club, balls, tees, the golf bag,
  a headcover or towel, and a phone. No alignment sticks, walls, chairs or mirrors.
  `tests/test_range.py` checks this for every drill.
- **One change, one branch, one pull request.** Describe what changed and how you tested it.
- **Tests pass before a merge.** CI runs the linters, the Python tests, the JavaScript tests and the
  web build on every push.
- **API shape changes:** bump `API_VERSION` in `routes/common.py`, `web/src/App.jsx` and
  `web/src/local/server.js`. If they differ,
  the app shows a yellow "old version is still running" banner.

## Set up

Needs Python 3.12 and Node 18 or newer.

```bash
git clone --recurse-submodules https://github.com/raphy-muthu/tsa-swing-analyzer.git
cd tsa-swing-analyzer
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt      # app packages + pytest, pytest-cov, httpx, ruff
cd web && npm install && npm run build && cd ..
bash app.sh                               # downloads the pose models on first run
```

`golfdb/` is a git submodule (github.com/wmcnally/golfdb). Only the reference-data tools need it.
If you cloned without `--recurse-submodules`, run `git submodule update --init`.

Not in git (app.sh builds or downloads them): `web/dist`, the `*.task` pose models, `certs/`.

## Run

```bash
bash app.sh                               # server on http://localhost:5050, opens the browser
bash "Restart Swing Analyzer.command"     # stops whatever holds :5050/:5443, then runs app.sh
```

- **Phone:** on the same Wi-Fi, open the `https://<ip>:5443` address that app.sh prints. The
  certificate is self-signed. The camera needs https.
- **Front-end work:** run `python server.py` and `cd web && npm run dev`. Vite sends `/api` to :5050.
  Run `cd web && npm run build` before you use app.sh again: the server serves `web/dist`.
- **Command line:** put clips in `sessions/<name>/clips/`, then
  `python analyze.py sessions/<name> --no-clap`. Add `--fast` for range mode (impact by sound, pose only
  around it, about 32 s for one swing on an M2 Mac). Two swings run at the same time (`--jobs`), about 44 s.
- **Drill diagrams:** `python -m swing.diagrams` writes `web/public/diagrams/*.svg`. Then build.

## How the code is organized

Three layers. The engine can change without a change to the app.

1. **Engine** (`swing/`, `analyze.py`, `checkin.py`). Video → MediaPipe pose → the hand-height signal
   finds impact (lowest point), top, takeaway (speed above 15% of peak) and address (stillest window
   before takeaway) → 13 measurements → urgency 1–10 against tour ranges → the fault to fix first.
   Writes `sessions/<name>/session.json`, `results/<clip>.json` and `images/<clip>_<phase>.jpg`.
2. **Server** (`server.py`, `routes/`). FastAPI on :5050 and https :5443. Serves those files, runs the
   engine as a subprocess, builds range sessions (`swing/range.py`) and keeps state in
   `sessions/practice.json`. Scores are computed again on each read, so a scoring change applies to
   old sessions too.
3. **App** (`web/`). React + Vite phone web app. Tabs: Progress, Analysis, Range, Drills.
   Range: Start → Reading → Session plan → Learn (first time only) → Do → Feel → Check swing → Summary.
   Drills: Library → Fault page → Drill detail.

| Where | What |
|---|---|
| `swing/pipeline.py`, `video.py` | video and audio, pose, impact by sound, phase photos, `analyze_clip()` |
| `swing/signals.py`, `phases.py` | phase detection |
| `swing/metrics.py` | the 13 measurements (torso lengths and degrees) |
| `swing/club.py` | swing plane from the club shaft (optional measurements) |
| `swing/scoring.py` | `METRICS` table, `urgency()`, style discount, fix-first ranking |
| `swing/track.py` | the body in every frame of a swing, for the lines and live numbers over the video replay |
| `swing/club3d.py` | the club in the 3D view: the typical pro's, corrected where your own shaft shows (never scored) |
| `swing/style.py`, `world.py` | the 5 most similar tour pros, using 3D pose |
| `swing/confidence.py` | how sure a result is, and why |
| `swing/plan.py` | second-person headlines and drills for the HTML reports |
| `swing/practice.py` | 6 fault families, 4-rung drill ladders (Hold, Slow, 70%, Full), gear |
| `swing/content.py` | drill text as the app shows it: steps, cues, costs |
| `swing/range.py` | bucket → session blocks, check-swing adapt, summary |
| `swing/progress.py` | the retest (did the last fix hold?) and the trend for each fault |
| `swing/tempo.py`, `data/tempo.json` | backswing-to-downswing ratio and the tour range |
| `swing/filelock.py` | one writer at a time for `history.json` |
| `swing/diagrams.py` | right/wrong drill pictures from the median pro pose |
| `report.py` | standalone HTML report for one swing (written by analyze.py) |
| `routes/` | API endpoints; `web/src/api.js` lists every call the app makes |
| `web/src/screens/` | one file per screen |
| `web/src/kit.jsx`, `daylight.css` | shared components and styles |
| `web/src/photo.jsx` | "You vs. a typical pro" photo overlay |
| `web/src/screens/Analysis.jsx`, `analysis/` | Analysis tab: side by side with a typical pro and why it matters, video replay, 3D view, every measurement |
| `web/src/screens/Share.jsx`, `card.js`, `sticks.js` | the share card and the coach link |
| `web/src/screens/Coach.jsx`, `coachlink.js` | the pages behind the two coach links, and what is in a link |
| `web/src/screens/Tempo.jsx`, `tones.js` | the tempo card and the tempo tones |
| `web/src/screens/range/handsfree.js`, `engine/strikes.js` | hands-free mode: counts balls by sound, says the swing thought |
| `web/src/screens/Trends.jsx`, `range/Retest.jsx` | progress for each fault, and the retest cards |
| `web/src/readError.js` | turns an engine error into words for the golfer |
| `web/src/screens/About.jsx` | landing page (`#/about`) |
| `web/src/engine/camcheck.js` | camera position tips before filming |
| `web/src/rig.js` | 3D stage and stick figure for the Analysis tab's 3D view (three.js) |
| `web/src/livemetrics.js` | the measurements in JavaScript, for the live camera check |
| `web/src/engine/` | in-browser engine (work in progress, see below) |
| `tools/reference/` | rebuild the GolfDB reference data (see below) |
| `tools/club/` | swing-plane tools: contact sheet, GolfDB batch, plane ranges |

## Reference data

- `data/ranges.json`: tour percentiles (2.5, 15, 50, 85, 97.5) for each measurement. Scores use it.
- `data/pro_pose.json`: median pro skeleton at 8 events (origin mid-hip at address, unit torso length).
- GolfDB: 193 usable down-the-line slow-motion driver swings. Excluded ids are in `swing/data.py`
  (`EXCLUDE`). Left-handed swings are mirrored.

To rebuild it (needs the GolfDB video, about an hour), run from the repository root:

```bash
bash tools/reference/run_step1.sh                # download clips, run pose on each one
python -m tools.reference.build_ranges           # data/ranges.json
python -m tools.reference.build_pro3d            # data/pro_3d.json for the 3D view
python -m tools.reference.build_pro_club         # then the pro's club: data/pro_club.json, and into pro_3d.json
python -m tools.reference.build_pro_photos       # data/pros/: real pros for Compare. Never commit or publish these
python -m tools.reference.build_tempo            # data/tempo.json, from the GolfDB labels (no video needed)
python -m tools.reference.eval_phases            # phase accuracy against GolfDB labels
```

## In-browser engine (work in progress)

`web/src/engine/` is a JavaScript port of the Python engine. The Python engine is the reference.

| JS file | Python it matches |
|---|---|
| `signals.js`, `phases.js`, `audio.js`, `data.js`, `metrics.js`, `scoring.js` | the matching `swing/*.py` files |
| `analyze.js` | `pipeline.analyze_clip` after pose (`analyzePose()`), plus the clip-timing checks |
| `world.js`, `style.js` | `swing/world.py` (3D body) and `swing/style.py` (matched pros) |
| `confidence.js` | `swing/confidence.py` (high, medium or low confidence) |
| `practice.js` | `swing/practice.py` (ladders, start rung, pass rule) and `content.coach` |
| `range.js` | `swing/range.py` (focus, session plan, check-swing adapt, summary) |
| `progress.js`, `tempo.js` | `swing/progress.py` and `swing/tempo.py` |
| `strikes.js` | none: listening for balls only happens on the phone |
| `practice-data.json` | the drills, coaching text and tempo range, exported from `practice.py`, `content.py`, `range.py` and `tempo.py` |
| `pro-styles.json`, `pro-3d.json` | the pros' swing shapes and the typical pro in 3D, exported from `data/` |
| `../local/server.js` | the API routes (`routes/*.py`), answered in the browser |
| `../local/video.js` | `pipeline.analyze_clip` with `fast=True`: pose on each frame, then the phase photos |
| `../local/queue.js` | one analysis at a time, and a time limit for videos that never load |
| `../local/store.js` | the `sessions/` folder: IndexedDB in the browser, memory in tests |

`web/src/api.js` sends each call to the Mac server when one answers, and to the browser engine when
none does. Add `?engine=browser` or `?engine=server` to the address to choose; `?engine=auto` resets.
The browser has the 3D view and the matched pros, but not swing plane: finding the club needs the Mac.

- Edit drills and text in the Python files only, then run `python tools/export_practice_data.py`.
  `tests/test_export.py` fails if you forget.
- `python tools/make_fixtures.py` writes `web/src/engine/__fixtures__/` from the Python engine.
- `cd web && npm test` checks that the JavaScript gives the same results.
- Run both tools again after any change to the Python engine.

## Demo swings

The app offers demo swings once there is at least one. To add one:

1. Film a swing from behind, on the target line, with sound. The golfer must agree that the video is public.
2. Put the video in `web/public/demo/`. Keep it short and under about 10 MB.
3. Add it to `web/public/demo/demo.json`: `[{"file": "swing.mp4", "title": "Driver swing", "note": "One swing, about 5 seconds"}]`.
4. Build, open the app and try it.

## Test

```bash
python -m pytest                # unit, API and pipeline tests, about 10 seconds; --cov must stay above 70%
ruff check .                    # Python lint
cd web && npm test              # JavaScript engine parity tests
cd web && npm run test:screens  # every screen, a whole session, accessibility
cd web && npm run lint          # ESLint
cd web && npm run format:check  # Prettier
python tests/make_clips.py      # once: builds the end-to-end test clips
python tests/e2e.py             # real swings through the real server, about 15 minutes
```
