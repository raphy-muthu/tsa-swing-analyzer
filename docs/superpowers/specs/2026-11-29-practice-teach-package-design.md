# Swing Analyzer: Practice + Teach package (design)

Date: 2026-11-29. Status: approved in chat, awaiting spec review.

## Goal and pitch
Swing Analyzer ships as a website first (App Store only if time allows). For TSA (theme: software that
improves how people learn, teach, practice or develop skills) it is promoted as **a practice coach that
brings your coach in**: it plans and checks your practice, proves whether a fix stuck, and lets a coach
review and assign work with no accounts. Main user: any golfer. Capacity: 5 new features on top of the
core website work, by Jan 17, 2027.

## Scope
In: foundation (local storage + ports), 1 retest first + readable progress, 2 tempo, 3 share card,
4 coach view by link, 5 hands-free range mode. Also the already-planned core work: in-browser upload
analysis, demo swings, static https deploy, camera-placement check, Plan 1 engine fixes, a confidence
label per result, onboarding and landing page.

Out: accounts, team/class mode, coach-built lesson plans, home mode, iron reference data, face-on camera,
AI chat coach.

## 0. Foundation
- `web/src/api.js` keeps its function names (`overview`, `session`, `swing`, `range`, `rangeProgress`,
  `rangeFinish`, `drills`, `drill`, `drillSeen`, `rangePractice`, `rangeFromSwings`, ...) but each one
  reads and writes a local store instead of calling `/api/*`. Screens change as little as possible.
- Store: IndexedDB, one database `swing-analyzer`, object stores:
  - `swings`: analysis result per swing (metrics, score, events, event_ms, impact_source), keypoints at
    each phase, phase photos as JPEG blobs.
  - `sessions`: range plans, block progress, check-swing results, retest result, date.
  - `drillsSeen`: drill ids whose Learn pages were shown.
  - `coach`: assignments received from coach links.
  - `meta`: schema version, settings (hands-free sensitivity, voice cues on/off).
- Ports to JS with Python-generated parity fixtures (same pattern as `web/src/engine/`):
  `swing/range.py`, `swing/practice.py`, `swing/content.py` (drill text becomes a JS module or JSON).
- Settings has "Delete all data", which deletes the database.
- Scores are recomputed from stored metrics on read (same idea as the server's `rescore()`), so scoring
  changes apply to old sessions.

## 1. Retest first and readable progress
Retest:
- When a range session starts and the previous session had a focus fault, the first block is
  "Retest: 1 swing for <fault>". The golfer films one swing; it is analyzed on the device.
- Held: that metric's urgency is 3 or less, OR it is at least 2 lower than the urgency when this fault
  first became the focus. Held adds 1 to the fault's "kept it" streak and moves the drill ladder up a rung.
- Slipped: the streak resets to 0 and the previous drill (same rung) returns as the session's main drill.
- The existing end-of-session check swing stays. Framing in the UI and TSA docs: the check swing tests
  right after practice; the retest tests whether it stuck a day or more later (retention).
- If no swing is filmed (skipped or failed), the session continues with the normal automatic focus and no
  streak change.

Progress tab:
- One row per fault the golfer has worked on: a small trend chart of that metric's urgency per session,
  the drills done between sessions, and the current streak.
- Wording describes what happened, not a cause: "Dropped 7 → 3 while you did the towel drill."

## 2. Tempo
- Metric: tempo ratio = (top − takeaway) / (impact − top) in milliseconds, from `event_ms`. Also show
  total swing time (takeaway → impact).
- Reference: `build_ranges.py` adds tempo percentiles from GolfDB event frames to `data/ranges.json`
  (and writes the fields it currently leaves out). Regenerate parity fixtures afterwards.
- Version 1 shows tempo as its own card against the tour range but does NOT include it in phase scores,
  overall, or fix-first. It becomes ranked only after real swings show it is reliable.
- Tempo trainer: a drill that plays three tones (start, top, impact) with Web Audio at a chosen ratio
  (default 3:1) and total time. Available in the Drills library and as a range block.

## 3. Share card
- A 1080×1350 PNG drawn on a canvas: before/after stick figures (from stored keypoints), the fault, the
  drill, the check-swing result, the date.
- Stick figures only by default; a toggle adds the golfer's phase photo.
- Mobile: Web Share API with the file (share sheet). Otherwise: download.

## 4. Coach view by link
Student → coach:
- "Send to coach" builds a summary: format version, date, metrics and urgencies, fix-first fault, drills
  done, check-swing result, keypoints at address/top/impact (rounded). No photos, no name.
- JSON → `CompressionStream("deflate-raw")` → base64url → `#/coach?d=<data>`. Target size about
  2–3K characters. The data is in the URL fragment, which browsers never send to the web server.
- Coach page: read-only session with the "You vs. a typical pro" stick-figure overlay and the metric list.
  The coach writes a note (max 280 characters), picks a drill and rung, and taps "Send back".

Coach → student:
- "Send back" builds `#/assign?d=<data>` with the note, drill id, rung, and the date of the session it
  answers.
- Opening it on the student's device saves the assignment to the `coach` store. The next range session
  starts with "Your coach assigned: …" and uses it as the focus; the golfer may choose the app's pick
  instead.

Safety:
- Every link has a format version; decode rejects unknown versions, data over the size limit, and fields
  that fail validation (types, ranges, known drill ids and metric keys).
- All coach text is rendered as plain text (React escaping; never as HTML).
- No accounts or identity; links can be forwarded, which the UI says plainly.

## 5. Hands-free range mode
- On the Do screen, with permission, the microphone feeds the existing click detector
  (`web/src/engine/audio.js` logic on streaming audio). Each strong click adds one ball; a block moves on
  automatically when its ball count is reached.
- Swing thought is spoken with `speechSynthesis`, less often as the block goes on (fading feedback).
- Screen Wake Lock keeps the screen on during a session.
- Shots from neighboring bays are the main risk. Mitigations: large +1 / −1 buttons always visible, a
  sensitivity setting, and "near only" mode (default) that ignores quieter clicks. The UI says the count
  is a helper.
- If microphone permission is denied or unsupported, the Do screen works exactly as today.

## 6. Schedule
| Week | Dates | Work |
|---|---|---|
| 2 | Nov 30 – Dec 6 | Foundation: ports + local store |
| 3 | Dec 7 – 13 | In-browser upload analysis, phase photos, real-phone speed test |
| 4 | Dec 14 – 20 | Deploy to static https host, live camera check on phones, demo swings |
| 5 | Dec 21 – 27 | Plan 1 engine fixes, tempo |
| 6 | Dec 28 – Jan 3 | Retest first, progress tab, share card |
| 7 | Jan 4 – 10 | Coach view by link, hands-free range mode; App Store go/no-go |
| 8 | Jan 11 – 17 | Onboarding, landing page, three-device test, old Practice flow removed, TSA docs |

If anything slips, hands-free range mode is cut first.

## 7. Testing
- Automated (`cd web && npm test`): parity tests for every ported Python module; tempo calculation;
  coach-link encode → decode round trip and rejection of bad links; retest held/slipped rule.
- Manual: full flow on iPhone Safari, Android Chrome and a laptop; one real range session for
  hands-free counting; coach link sent through iMessage and another messaging app.

## Earlier decisions this touches (from CLAUDE.md)
- "No per-ball logging": still true. Hands-free mode counts balls to move through blocks; it records no
  per-ball outcome.
- "The check swing is the real retest": kept. The retest-first block adds a delayed retention test at
  the start of the next session; it does not replace the check swing.
- "Troy designs in Claude Design and hands back HTML prototypes": new screens (progress rows, coach page,
  assign banner, share card, hands-free controls) need his designs or his sign-off before they are built
  to final polish. Functional versions may come first in the existing v6 style.

## Constraints carried over
- Drills use common gear only (club, balls, tees, bag, headcover/towel, phone).
- Python engine stays the reference; regenerate fixtures after engine changes.
- No commits by Claude; the team moves changes into github.com/HizStory/swing-analyzer.
- TSA: the build should be Troy's own work; he should understand each piece before it ships.
