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
- **API shape changes:** bump `API_VERSION` in both `server.py` and `web/src/App.jsx`. If they differ,
  the app shows a yellow "old version is still running" banner.

## Set up

Needs Python 3.12 and Node 18 or newer.

```bash
git clone --recurse-submodules https://github.com/raphy-muthu/tsa-swing-analyzer.git
cd tsa-swing-analyzer
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt      # app packages + pytest, httpx, ruff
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
  around it, about 30 s per swing).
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
3. **App** (`web/`). React + Vite phone web app. Tabs: Progress, Range, Drills.
   Range: Start → Reading → Session plan → Learn (first time only) → Do → Feel → Check swing → Summary.
   Drills: Library → Fault page → Drill detail.

| Where | What |
|---|---|
| `swing/pipeline.py`, `video.py` | video and audio, pose, impact by sound, phase photos, `analyze_clip()` |
| `swing/signals.py`, `phases.py` | phase detection |
| `swing/metrics.py` | the 13 measurements (torso lengths and degrees) |
| `swing/club.py` | swing plane from the club shaft (optional measurements) |
| `swing/scoring.py` | `METRICS` table, `urgency()`, style discount, fix-first ranking |
| `swing/style.py`, `world.py` | the 5 most similar tour pros, using 3D pose |
| `swing/plan.py` | second-person headlines and drills for the HTML reports |
| `swing/practice.py` | 6 fault families, 4-rung drill ladders (Hold, Slow, 70%, Full), gear |
| `swing/content.py` | drill text as the app shows it: steps, cues, costs |
| `swing/range.py` | bucket → session blocks, check-swing adapt, summary |
| `swing/diagrams.py` | right/wrong drill pictures from the median pro pose |
| `report.py` | standalone HTML report for one swing (written by analyze.py) |
| `routes/` | API endpoints; `web/src/api.js` lists every call the app makes |
| `web/src/screens/` | one file per screen |
| `web/src/kit.jsx`, `daylight.css` | shared components and styles |
| `web/src/photo.jsx` | "You vs. a typical pro" photo overlay |
| `web/src/rig.js` | 3D stage and stick figure for See it in 3D (three.js) |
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
python -m tools.reference.build_pro3d            # data/pro_3d.json for See it in 3D
python -m tools.reference.eval_phases            # phase accuracy against GolfDB labels
```

## In-browser engine (work in progress)

`web/src/engine/` is a JavaScript port of signals, phases, audio impact, data clean-up, metrics,
scoring and the clip-timing checks. `analyzePose()` matches the part of `pipeline.analyze_clip` after
pose. The Python engine is the reference.

- `python tools/make_fixtures.py` writes `web/src/engine/__fixtures__/` from the Python engine.
- `cd web && npm test` checks that the JavaScript gives the same numbers.
- Run `make_fixtures.py` again after any change to the Python engine.

## Test

```bash
python -m pytest                # unit and API tests, about 2 seconds
ruff check .                    # Python lint
cd web && npm test              # JavaScript engine parity tests
cd web && npm run lint          # ESLint
cd web && npm run format:check  # Prettier
python tests/make_clips.py      # once: builds the end-to-end test clips
python tests/e2e.py             # real swings through the real server, about 15 minutes
```
