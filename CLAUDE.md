# Swing Analyzer: handoff for Claude Code

Golf swing coaching app for Troy's TSA Software Development project (2026-27 theme: software that
improves how people learn or practice a skill). A golfer films 1-2 down-the-line swings at the range;
the app measures 13 body positions against 193 tour swings, picks the biggest fault, and turns a bucket
of balls into a coached session: warm-up, drills, a check swing (the retest), targets, holes.

This file was written at the end of a long Claude session (Nov 3-14, 2026) that built everything here.
Read it first; it has the decisions, the layout, and what's still open.

## Working with Troy
- Be concise and direct. Give a concrete recommendation, not a menu. Call him out when he's heading
  down a non-optimal path.
- "If you can do it, do it": write the code (including core logic), then explain the reasoning briefly.
- Build iteratively; test before saying it works (Playwright screenshots of the app are the norm).
- The app is for ANY golfer, not just Troy: drills may only use common gear (club, balls, tees, golf
  bag, headcover/towel, phone). No alignment sticks, walls or chairs.
- TSA: the build should be Troy's own project. His dad may review/advise; check the event rules before
  an adult writes features.

## Run it
```bash
bash app.sh                               # starts the server, opens http://localhost:5050
bash "Restart Swing Analyzer.command"     # stops whatever holds :5050/:5443, then runs app.sh
```
- Phone (same Wi-Fi): the https://<ip>:5443 address app.sh prints (self-signed cert; camera needs https).
- Front-end dev: `python server.py` + `cd web && npm run dev` (Vite proxies /api to :5050).
  ALWAYS `cd web && npm run build` before using app.sh: the server serves web/dist.
- After changing an API response shape, bump API_VERSION in BOTH server.py and web/src/App.jsx.
  A mismatch shows a yellow "old version is still running" banner (= restart the server).
- Python: .venv (3.12) with mediapipe, opencv-python, numpy, scipy, imageio-ffmpeg, fastapi, uvicorn,
  python-multipart. Node: React 18.3.1, Vite 5.4.11, @mediapipe/tasks-vision 1.1.1 (exact versions).
- CLI analysis: put clips in sessions/<name>/clips/, then `python analyze.py sessions/<name> --no-clap`
  (`--fast` = range mode: impact by sound, pose only around it, ~30 s/swing).
- Regenerate drill diagrams: `python -m swing.diagrams` (writes web/public/diagrams/*.svg), then build.
- Repo: github.com/raphy-muthu/tsa-swing-analyzer (public TSA copy). Not in git (app.sh rebuilds/downloads them):
  web/dist, the *.task pose models, certs/. GolfDB video under data/ (clips, pose, previews, sheets)
  is also out of git; only needed to rebuild data/ranges.json, via prep_golfdb.py + extract_pose.py.

## Set up on a new machine
golfdb/ is a git submodule pointing at the public upstream repo github.com/wmcnally/golfdb
(GolfDB labels, golfDB.pkl). It is only needed for the reference pipeline, not to run the app.
```bash
git clone --recurse-submodules https://github.com/raphy-muthu/tsa-swing-analyzer.git
cd tsa-swing-analyzer
git submodule update --init          # if you cloned without --recurse-submodules
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt        # requirements-dev.txt adds pytest + httpx
cd web && npm install && npm run build && cd ..
bash app.sh                          # downloads the pose models on first run
```

## Architecture (three layers; the engine can change without touching the app)
1. Engine (`swing/`, `analyze.py`, `checkin.py`): video -> MediaPipe pose (heavy model) -> hand-height
   signal finds impact (deepest point), top, takeaway (speed > 15% of peak), address (stillest window
   before takeaway) -> 13 metrics -> urgency 1-10 vs tour ranges -> fix-first -> plan.
   Writes sessions/<name>/session.json, results/<clip>.json, images/<clip>_<phase>.jpg (+ keypoints and
   crop boxes per phase).
2. Server (`server.py`, FastAPI :5050 and https :5443): serves those files, runs the engine as
   subprocesses, builds range plans (`swing/range.py`), stores state in sessions/practice.json.
   Scores are re-computed on every read (`rescore()`), so scoring changes apply to old sessions.
3. App (`web/`, React + Vite phone web app, design "v6"): tabs Progress / Range / Drills.
   Range = Start -> Overview (timeline) -> Learn (4 pages, first time a drill appears) -> Do (glance
   screen, "range mode" black-on-white) -> Feel sheet -> Check swing -> Summary.
   Drills = Library -> Fault page -> Drill detail.

## Code map
| File | What |
|---|---|
| swing/video.py, pipeline.py | video/audio, pose, impact by sound, phase photos, analyze_clip() |
| swing/signals.py, phases.py | phase detection |
| swing/metrics.py | the 13 metrics (torso-length units / degrees) |
| swing/scoring.py | METRICS table, urgency(), style discount (pinned-low trail elbow = style), fix_first |
| swing/plan.py | second-person HEADLINES per (metric, side) |
| swing/practice.py | 6 fault families, 4-rung ladders (Hold/Slow/70%/Full), direction VARIANTS, GEAR, ladder(), passed() |
| swing/content.py | drill text as shown: STEPS (3 lines), CUES (<=6 words, external focus), COSTS, PRO_LINE |
| swing/range.py | choose_focus, focus_for ("Practice this"), build (bucket -> blocks), adapt (check swing), summarize |
| swing/diagrams.py | right/wrong drill SVGs drawn from data/pro_pose.json |
| swing/club.py | swing plane: finds the shaft from the hands (thin moving line), club_plane_back/down in degrees |
| tools/club/ | sheet.py (contact sheet for one clip), batch.py (GolfDB run), ranges.py (adds plane ranges) |
| server.py | app setup, static files, https cert, startup |
| routes/ | API endpoints: sessions.py, drills.py, range.py, models.py, common.py (shared helpers); see web/src/api.js for what the app calls |
| web/src/screens/Range.jsx, Drills.jsx | v6 range flow and Drills tab |
| web/src/photo.jsx | "You vs. a typical pro" photo overlay for every metric |
| web/src/kit.jsx, daylight.css | shared Daylight components and styles; ui.jsx = a few pieces for LiveCheck/3D |
| web/src/livemetrics.js | exact JS port of the metrics for the in-browser live camera check |
| build_ranges.py, prep_golfdb.py, extract_pose.py, eval_phases.py | one-off GolfDB reference pipeline |

## Data
- data/ranges.json: tour p2.5/p15/p50/p85/p97.5 per metric (the scoring reference).
- data/pro_pose.json: median pro skeleton at 8 events (origin = mid-hip at address, unit = torso).
- GolfDB: 193 usable down-the-line slow-mo driver swings. 30 fps labels doubled for the 60 fps clips.
  Excluded ids in swing/data.py EXCLUDE. Lefties mirrored with L/R swap.
- sessions/: Troy's sessions (one real swing so far: 2026-11-03_test), history.json, practice.json.
- media/<drill id>.mp4|jpg: optional drill demo, attached automatically.

## Decisions already made (don't relitigate without a reason)
- Camera: down-the-line only. Club path/face would come from Troy's Garmin R50 (not integrated).
- Swing plane (Dec 3): measured from the video, no extra model (SAM 2 tracking was tried: too slow
  and lost the thin shaft). With the hands at hip height going back/down, the angle between the shaft
  and the hands->ball line: + steep / over the top, - flat / stuck. Optional metrics: left out when the
  club can't be seen (about 1 in 3 tour swings going back, 1 in 4 coming down). No club head speed.
- Scoring: urgency 1-3 inside p15-p85, 3-6 out to p2.5/p97.5, 6-10 beyond; noise subtracted.
  Phase score = worst metric; overall = worst phase (using the style-adjusted rank_urgency).
- Focus: go with what the swings show. The top fault at 4+ is coached; thin evidence (a single-swing 4,
  or 2 swings that disagree) gets a warning line, not a refusal. Only nothing above 3 -> target session.
- No per-ball logging. The drill's prop is the feedback; one optional "How did that feel?" per block;
  the check swing is the real retest. Not yet -> rest of bucket becomes more drill + feel work.
- Learn shows once per drill (server tracks seen_drills); after that only the swing thought.
- Visuals come from pose data, not filmed video: photo overlay + right/wrong stick figures.
- Design: Troy designs in Claude Design and hands back HTML prototypes + README; build to them.

## On-device engine (JS port, started Nov 28, 2026)
- Direction proposed by Raphael's side: the website runs the engine in the user's browser (no Mac
  server), App Store later only if time allows. Not yet agreed with Troy: hosting is still open item 3.
- `web/src/engine/` is a JS port of signals, phases, audio impact, data clean-up, metrics, scoring and
  the clip-timing checks; `analyzePose()` = the part of `pipeline.analyze_clip` after pose.
  Not ported: swing plane (`swing/club.py`, works on video pixels), style matching (`swing/style.py`),
  range/practice/content. The Python engine stays the reference.
- Parity tests: `.venv/bin/python tools/make_fixtures.py` writes `web/src/engine/__fixtures__/`;
  `cd web && npm test` checks the JS against them. Regenerate fixtures after any Python engine change.
- Feature design for the TSA version: docs/superpowers/specs/2026-11-29-practice-teach-package-design.md

## Open work (priority order)
1. Range test with real swings; compare scores and phase frames with what a coach sees.
2. iPhone test: Safari upload (keeps 240 fps?), https cert flow, Wake Lock, live check fps.
3. Hosting so it works away from the Mac (cloud CPU server, or move pose to the phone).
4. Coach review of the 33 drills, steps, cues and "what it costs" lines.
5. Outdoor test of black-on-white vs white-on-black on the Do screen.
6. TSA: the unused parts of the outside contributor's 3D commit (159a2a1) were removed Dec 6 (GVHMR/SAM 2 tools,
   Swing3D, the v2 compare app, swing3d data). web/src/rig.js (See3D's 3D stage and rig) started
   in that commit; it was pruned to what See3D uses. Decide how to credit it in the AI/resources form.
7. Tests: `python -m pytest` (unit + API, ~2 s), tests/e2e.py (~15 min), eval_phases.py.

## More context
Design briefs and research notes live in Troy's Claude project "Swing Analyzer" (docs: scoring,
practice-research, practice-system, range-sessions, drill-visuals, drills-ui-handoff, range-ui-v6,
capture-protocol, reference-data-notes, app-architecture). Ask Troy to paste any you need.
