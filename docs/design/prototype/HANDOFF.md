# Swing Analyzer: rebuild the UI to match the Daylight prototype

You are working in the `swing-analyzer` repo (React + Vite in `web/`, Python engine and FastAPI server at the root). Rebuild the web app's screens so they look and behave almost exactly like the Claude Design prototype described here: **layout, colors, type and animations**. The engine, the API and the scoring stay as they are. Only the UI changes.

## 0. Ground rules

- **Reference files:** every prototype screen is in `docs/design/prototype/*.dc.html`. Each one is a single screen at 390×844 with **inline styles that are the source of truth** for spacing, sizes, radii and copy. Read the matching file before building each screen, and copy its numbers.
  - File format: HTML with `{{ name }}` template values, `<sc-if value>` (conditional), `<sc-for list as>` (loop) and `<dc-import name>` (embeds another screen). A `class Component extends DCLogic { renderVals() {...} }` script supplies the values and the state logic. It isn't runnable here; treat it as a spec.
  - Image paths: `/diagrams/*.svg` already exist in `web/public/diagrams/`. `FRAME:setup`, `FRAME:top` and `FRAME:impact` mean "this session's video frame at that position", the same frames `FaultVisual.jsx` already uses.
  - Some files contain shortcuts marked **"Prototype: …"** (for example "Prototype: skip to my plan ›" and "Prototype: see result ›"). Don't build those; wire the real events instead.
- **Colors and type are already done.** Commit `98e6869` set them in `web/src/styles.css`. Keep the tokens and reuse them (`var(--bg)`, `var(--ink)` and so on). Don't add new hard-coded colors outside the exceptions listed in section 1.
- **Scores are 1–10, lower is better.** 1–3 = pro range (green **circle**), 4–6 = unusual (amber **square**), 7–10 = far off (red **double square**: a square with a second square inset inside it). Never flip this.
- **Always say "Swing check"**, never "check swing".
- **Never crop a swing image.** Every swing photo or video frame shows the whole frame, head to feet: `object-fit: contain` at the frame's own aspect ratio, about 9:10. Overlays are drawn in the frame's pixel space (`viewBox="0 0 809 900"` for the current frames) on top of the full image.
- **Everything that looks tappable must be tappable** and go where its label says (see the flow in section 4).
- **Keep copy short.** Use labels, tags and pictures, not paragraphs. Use the prototype's exact copy.
- Keep the existing 3D pipeline working: `Swing3D.jsx`, `See3D.jsx`, `v2/`.
- Work one screen at a time, and commit after each screen with a short message.

## 1. Tokens (already in `styles.css`)

| Token | Value | Use |
|---|---|---|
| `--bg` | `oklch(0.97 0.006 95)` | Page background (warm off-white) |
| `--card` / `--raise` | `#fff` | Cards |
| `--raise2` | `oklch(0.93 0.006 95)` | Secondary buttons, chips, selected toggles |
| `--edge` | `oklch(0 0 0 / .07)` | Card outline: `box-shadow: inset 0 0 0 1px var(--edge)` |
| `--line` | `oklch(0.88 0.006 95)` | Dividers, tab bar top border, inactive progress segments |
| `--ink` | `oklch(0.17 0 0)` | Text, primary buttons (ink background with `--bg` text), links |
| `--mute` | `oklch(0.42 0 0)` | Secondary text |
| `--faint` | `oklch(0.6 0 0)` | Tertiary text, inactive tab icons |
| `--good` / `--warn` / `--bad` | `oklch(0.52 0.15 150)` / `oklch(0.6 0.15 62)` / `oklch(0.55 0.21 27)` | Scores and the right/wrong captions **only** |
| `--frame` | `oklch(0.24 0.01 160)` | Dark panels behind drill drawings (the drawings are white lines) |

These areas stay dark on purpose:
- The Swing check camera screen.
- The 3D stage.
- Photo frames (black behind the swing frame).
- The drill-drawing panels.

The overlay lines on photos keep their own colors: You = white solid, Address = white dashed, Pro = `#6ee7a8`.

**Type:** one typeface (`var(--sans)`; numbers use it too). Sizes **13 / 15 / 17 / 24 / 34 / 44** and weights **500 / 800** only.

| Role | Size and weight |
|---|---|
| Screen title | 34 / 800, letter-spacing −0.025em |
| Section title (e.g. "Swing positions") | 24 / 800 |
| Small caps label (e.g. "FIX FIRST", "DRILLS") | 13 / 800, letter-spacing .06em, `--mute` |
| Body / row title | 17 |
| Secondary line | 15, `--mute` |
| Tab labels and fine print | 13 |
| Big numbers and the swing thought | 44 (the swing thought auto-fits its width, 28–80) |

## 2. Shared components

- **Screen:** 390 wide (the app's existing `max-width: 430px` frame is fine). Side padding is 16–20, top padding 56–60. **The screen height is fixed and the content scrolls inside it.** Pinned bars stay at the bottom while content scrolls under them. Hide scrollbars.
- **Tab bar:** 83px high, top border `inset 0 1px 0 var(--line)`, background `--bg`. Three tabs: Progress, Range, Drills (keep the current icons). The active tab is `--ink`; the others are `--faint`.
- **Back link:** `‹ Label` at 17, color `--ink`, min-height 44. Label it with where it goes: "Progress", "History", "Drills" or "Back".
- **Card:** white, radius 24, padding 20, `inset 0 0 0 1px var(--edge)`.
- **Primary button:** height 52–56 (72 on range-mode screens), full width, pill radius, `--ink` background with `--bg` text, 17/500 (21 in range mode).
- **Pinned bottom bar:** `margin: 0 -20px; padding: 14px 20px 16px; background: var(--bg); box-shadow: 0 -1px 0 var(--line)`.
- **Tags:** pill, height 32, padding 0 12, outline `inset 0 0 0 1.5px var(--bad)`, text `--bad`, 15/800. Used for "Blocks" and "Hooks", preceded by a "Causes" or "Fixes" label in `--mute`.
- **Score badge:** sizes 36 / 40 / 44 / 48.
  - Good: circle with a 2.5px ring.
  - Warn: square (radius ≈ size × 0.25) with a 2.5px ring.
  - Bad: square plus an inner square inset by ≈ size × 0.13 with radius ≈ size × 0.15.
  - The number sits inside in the band color, 800 weight.
- **Stats row:** three columns divided by 1px lines. Number at 24–34/800 over a label at 13 `--mute` (e.g. "46 minutes | 70 balls | 7 blocks").
- **Gear chips:** "You need" in `--mute`, then `--raise2` pills ("Club", "Balls", "Golf bag", "Phone").
- **Drill row:** a 60×60 `--frame` thumbnail (radius 16) with the drawing at 52×52 `contain`, then title 17 over a subtitle 15 `--mute`. Rows are divided by `inset 0 -1px 0 var(--line)`.
- **Layer toggles** (photo overlays): pills for **You / Address / Pro** with a line swatch. On = `--raise2` background with a 2px `--ink` ring; off = transparent at 35% opacity. They show and hide that layer. Address is hidden by default at Setup.

## 3. Screens

Each entry gives the reference file → the current owner in code → what to build. Take exact copy and sizes from the reference file.

1. **First run** (`FirstRun`, new; show when there are no sessions, instead of `Progress` → `Empty`). Three swipeable pages with tappable dots and a Skip link top right (hidden on the last page).
   - **Page 1:** two drill figures, "✓ The pros" and "✕ Your one fault". Title "Fix one thing at a time." Subtitle "Film a swing. We find what matters most."
   - **Page 2:** "How it works", three rows: Film (1 or 2 swings) · Find (Your fault, judged against tour pros) · Practice (Your bucket, coached ball by ball).
   - **Page 3:** "Film from behind" with the setup diagram (phone on the bag, bag well back from the ball, a "You" dot only, no body). "The camera tells you when you're in frame."
   - **Bottom:** "Next", which becomes **"Film my first swing"** (→ Range start) on page 3, plus "Look around first" (→ Progress).
2. **Progress** (`Progress` → `Progress.jsx`).
   - Title "Progress" with the date at the right.
   - **FIX FIRST** card: the fault as a short coach phrase ("Hips push toward the ball"), the "Causes" tags Blocks and Hooks, primary "Start a range session" (→ Range start) and "See it in 3D ›" (→ See3D).
   - "Swing positions" title, then three tiles (Setup / Top / Impact). Each tile is 112 tall, a white card with radius 20, a 44px score badge and the label; it goes to Session at that position.
   - A "Swing history" row (icon, "2 sessions, since Nov 3", ›) → Swing history.
   - Leave 36px between the groups.
   - **Remove:** the big overall ring, the "Judged against pros…" line and the sessions chart.
3. **Swing history** (`SwingHistory`, new route, e.g. `#/history`). Back "‹ Progress", title "Swing history". Sessions grouped under month labels.
   - Each row: icon, title (e.g. "Range session", "Swing analysis", "Full analysis"), subtitle with date and detail ("Dec 1 · Swing check passed", "Nov 21 · 2 swings"), then a score badge on the right. Range sessions show a mini "7 → 3".
   - Rows go to that Session.
4. **Session** (`Session` → `Session.jsx`). Back "‹ History", title is the date, subtitle is the session type.
   - Three phase tiles (Setup / Top / Impact) that **switch the view**. The selected tile gets a 2px ink ring.
   - The full frame for that phase at 350×389 with the overlay layers and toggles, plus a "3D ›" link.
   - A list titled "AT SETUP", "AT THE TOP" or "AT IMPACT": each measurement as name plus plain words plus a score badge. Rows scoring 4 or more get a "Drills ›" chip → Fault page.
5. **See it in 3D** (`See3D` → `See3D.jsx`, keep the real three.js view).
   - Back link, title is the fault phrase.
   - Dark stage with drag-to-orbit; "You" and pro-name toggle chips at the top left; a "Hips: close / off / far off" pill in the heat color.
   - Camera chips: Behind / Face-on / Above.
   - Play/pause, a scrubber, and a speed chip that cycles **1× → ½× → ¼× → ⅛×**.
   - **No event labels on the scrubber.** Fine print: "Built from one camera, so depth is an estimate. Drag to turn it."
6. **Range start** (`RangeStart` → `Range.jsx` `Start`). Title "Range".
   - **SWINGS:** two radio cards, "Film 1 or 2 swings · Now, at the range" and "Use earlier swings · From Nov 21". The selected card gets a 2px ink ring.
   - **BUCKET:** four tiles: 35 Small / 70 Medium / 100 Large / ··· Other. The selected tile is ink on bg. "Other" shows a − [N balls] + stepper in steps of 5, range 10–200, default 50.
   - Primary "Build my session". Lower down, a "Full analysis · About 10 slo-mo swings ›" row.
7. **Reading your swings** (`ReadingSwings` → `Range.jsx` `Analyzing`).
   - "Swing 1 of 2", then the title "Reading your swings".
   - A 240-tall black box with the full frame (`contain`, 60% opacity) and a scan line sweeping up and down.
   - A step list: Finding the swing → Finding address → Measuring your hips → Comparing with pros (see animation C).
   - A "Get ready · About 40 s left" card with gear chips.
   - Failed state: "Couldn't read your swings", "Keep your whole body and the club in frame.", "Film again" / "Use earlier swings".
   - Goes to the session plan when done.
8. **Session plan** (`SessionPlan` → `Range.jsx` `Overview`). This screen is workout-app style.
   - Title is the goal ("Keep your hips back"), with "Fixes" Blocks / Hooks tags.
   - Stats row (minutes · balls · blocks), then the gear chips.
   - Grouped sections:
     - **WARM UP:** a golf ball on a tan tee icon, "Up next".
     - **DRILLS:** drill rows with thumbnails and "Level · dose".
     - **SWING CHECK:** "One swing, filmed · Decides what comes next".
     - **PLAY:** play rows.
   - Pinned primary "Start session" above the tab bar.
9. **Learn** (`Learn` → `Range.jsx` `Learn`). Shown before a drill the first time. Black range-mode top bar with the drill name and a "Hold" outline pill; Skip at the right. Three swipeable pages:
   - **Why:** the fault title, the Causes tags, the full impact frame at 342×380 with the You / At address / Pro lines, and a legend.
   - **What it looks like:** right and wrong drill figures side by side, with ✓/✕ captions in good/bad.
   - **Do it:** gear chips, three numbered steps ("Bag behind you", "Slow to impact", "Hold 3 seconds"), and a "Your swing thought" card.
   - Tappable dots sit close together (narrow buttons with 4px padding). The last-page CTA is "Start · 10 holds" → Do.
10. **Do** (`Do` → `Range.jsx` `Do`). This is range mode (keep its light/dark toggle). Two layers:
    - **Picture layer:** right and wrong figures side by side (columns 1.15fr / 1fr, panels 230 tall, drawings at fixed px sizes, never `height: 100%`). Captions go **below** the images: "✓ Backside stays on the bag" and "✕ Not this".
    - **Swing thought layer:** centered in the space between the images and the bottom controls. It's two non-wrapping lines ("“Lead pocket / into the bag.”") auto-sized to span the full width.
    - Header: block label ("2 of 7 · Hold") over the drill name, with the screen toggle and pause ✕ (→ Session plan).
    - A seven-segment progress bar.
    - The dose pill ("10 holds") plus a "How to" toggle that swaps the pictures for the three steps.
    - **"Done, next block"** opens the Feel sheet.
11. **Feel sheet** (`FeelSheet` → `Range.jsx`, replaces the current feel prompt). A bottom sheet over the Do screen (animation A).
    - Grab handle. "‹ Back to drill" (outline pill) on the left and "10 holds done" on the right.
    - **"How did that feel?"** (30–34/800).
    - Continuous 1–10 slider: the number rides above the thumb, with "1" and "10" at the ends. See animation A for the details.
    - Button "Skip, next block" until the user answers, then "Next block". Under it: "Next: Bag half swings, 20 balls".
    - The user is never trapped: tapping the blurred background, dragging down or scrolling up closes the sheet back to Do.
12. **Swing check camera** (`SwingCheckCamera` → `LiveCheck.jsx`). A full-screen dark camera view showing the **whole frame** (`contain`).
    - Top: "Swing check · 5 of 7" and a pause ✕.
    - A status pill that steps through these states:
      - **framing:** "Step back to fit your feet", with a dashed white guide.
      - **ready:** "Good spot. Swing when ready.", with a solid green guide and green pill.
      - **recording:** "Recording", with a red pill and a red 6px inset edge.
      - **saved:** "Got it. Measuring…".
    - A hint line at the bottom.
    - It records automatically on the swing (no record button). Add a small manual record fallback.
13. **Swing check result** (`SwingCheckResult` → `Range.jsx` `Check`). Range mode.
    - "Swing check · 5 of 7" and the seven-segment bar.
    - Pass: "Goal reached." / "Your hips stayed back through impact, like the pros." Not yet: "Not yet." / "Your hips still move toward the ball, but less than before."
    - The full frame, 380 tall, `contain`.
    - A row with the start score badge, →, the now badge (animation B), and "Early extension" over "Far off → Pro range".
    - "Next: …" line. CTA "Keep going" (→ next block or Summary) or "Back to feel work" (→ Do).
14. **Summary** (`Summary` → `Range.jsx` `Summary`).
    - "Dec 1 · Range session", the title "Goal reached." or "Not yet.", and a subtitle.
    - A card with 7 → 3 and "Swing check · Far off → Pro range".
    - Stats row.
    - **BLOCKS** list with checkmarks and "Felt it 8/10" on the right.
    - "Next time starts at · Full / 70%".
    - "Done" (→ Progress) and "See this fault's drills" (→ Fault page).
15. **Drills library** (`DrillsLibrary` → `Drills.jsx` `Library`). Title "Drills".
    - **YOUR FOCUS** card: a 124×148 drawing panel, "Hips push toward the ball" with **"Early extension" small underneath**, the score badge and "4 drills".
    - **ALL FAULTS:** a two-column grid of fault cards (drawing panel 116 tall plus the name and drill count): Trail arm, Head movement, Arm hang, Address posture, Backswing posture.
16. **Fault page** (`FaultPage` → `Drills.jsx` `Family`). Back "‹ Drills".
    - Title is the coach phrase, with the technical name small underneath, then the Causes tags.
    - The **full** impact frame at 350×389 with the layer toggles and "3D ›".
    - **MEASURED:** chips with a score badge ("Early extension 7", "Spine at impact 2").
    - **YOUR LADDER:** a four-step stepper (Hold → Slow → 70% → Full) with "Start here", then four drill rows (→ Drill detail) and "Other drills for this fault ›".
    - Pinned "Bucket 35 / 70 / 100" segmented control plus "Practice this · N balls" (→ Session plan).
17. **Drill detail** (`DrillDetail` → `Drills.jsx` `DrillDetail`). Back link.
    - Right/wrong hero figures.
    - Title, then a stats row (Hold level · 10 holds · 3 minutes).
    - Gear chips, then a "YOUR SWING THOUGHT" card.
    - **DO IT:** three numbered step tiles.
    - A "Check it with the camera" row (→ Swing check camera).
    - Pinned "Try it now · 10 holds" (→ Do).
18. **States** (`States`, `StateLoading`, `StateOffline`, `StateUpdate`). Apply these to Progress:
    - **Empty:** "No swings yet", "Film 1 or 2 to find your fault.", "Film my first swing".
    - **Loading:** skeleton blocks.
    - **Offline:** "Can't reach your computer", "Check it's on and Swing Analyzer is running.", "Try again".
    - **New version:** an ink pill at the top, "New version ready · Reload". This replaces the current stale-server banner.

## 4. Flow (what every tap does)

- **First run:** Film my first swing → Range start. Skip / Look around first → Progress.
- **Progress:**
  - Start a range session → Range start.
  - See it in 3D → See3D.
  - Position tiles → Session.
  - Swing history → History, whose rows → Session.
- **Session:**
  - ‹ History → History.
  - Drills chip → Fault page.
  - 3D › → See3D.
- **Range:**
  - Range start → Reading your swings → Session plan.
  - Start session → Learn the first time, otherwise → Do.
  - Do → Done → Feel sheet → Next block → the next block in the plan. When the next block is the swing check → Camera → Result.
  - Result: pass → next play block, or → Summary at the end. Not yet → Do (feel work).
  - Summary: Done → Progress. See this fault's drills → Fault page.
  - Pause ✕ on any range-mode screen → Session plan.
- **Drills:** Library → Fault page → Drill detail → Try it now → Do.
- **Tab bar** works everywhere it's shown.

## 5. Animations (match these timings)

Wrap everything in `@media (prefers-reduced-motion: reduce)` that turns it off.

**A. Feel sheet**
- **Opening:** the sheet slides up, `translateY(100%) → 0`, over 0.46s `cubic-bezier(.2,.9,.25,1)`. Put the animation on a **wrapper** with `fill-mode: backwards`, so the sheet's own drag transform still works afterwards. At the same time the scrim fades in (opacity 0 → 1, 0.4s ease-out).
  - Scrim: `rgba(246,244,238, 0.6 × fade)` with `backdrop-filter: blur(14px × fade)`, where `fade = max(0, 1 − dragY / 320)`. It covers the whole screen, and the blur fades as the sheet is dragged down.
- **Closing:** the sheet slides `→ translateY(100%)` over 0.26s `cubic-bezier(.4,0,1,1)` while the scrim fades out over 0.26s. Unmount at 260ms.
  - Drag past 220px closes it; a shorter drag snaps back.
  - Scrolling the wheel up past 220px also closes it.
- **Slider:**
  - Native range input, min 1, max 10, step 0.01. Track 16px tall, radius 8.
  - Thumb 34px: an ink center with a 5px border whose color is interpolated along the gradient at the thumb's position.
  - Fill = `linear-gradient(to right, var(--bad) 0%, var(--warn) 38%, oklch(0.45 0.14 150) 72%)`, visible only **up to the thumb**. Past it, the track is `--line`: `background: linear-gradient(to right, transparent var(--pct), var(--line) var(--pct)), var(--grad)`.
  - The number (44/800, tabular) rides above the thumb and scales to 1.12 while dragging (0.12s ease-out).
  - On release, the value eases to the nearest integer over 160ms, `1 − (1 − k)³`.
  - Before the user answers, the number shows "–" and the thumb border is `--line`.

**B. Swing check result score**
- The "now" badge starts at a red 7 (double square). After 600ms it counts down one step every 240ms to the result (3 for a pass, 6 for not yet).
- Each step updates the band color. `border-radius` (12 → 24 at 48px) and colors use 0.35s / 0.3s transitions, and the inner square fades out (opacity 0.3s) when the score leaves the red band.
- **On landing:** a pop (`scale 1 → 1.18 → 1`, 0.42s `cubic-bezier(.2,.8,.2,1)`) plus a ring pulse behind it (same shape, `scale 1 → 1.8`, opacity .7 → 0, 0.7s ease-out).
- The title and line rise in (`translateY(12px)`, opacity 0 → 1, 0.35s ease-out) with a **1.5s delay**, so they arrive after the score lands.

**C. Reading your swings**
- Steps appear one at a time, every 1.1s, and run once (no loop).
- A new row rises in: `translateY(8px)`, opacity 0 → 1, 0.35s ease-out.
- The current step shows a 20px spinner: 2.5px border in `--line` with the top in `--ink`, 0.9s linear infinite.
- A finished step becomes a 24px ink circle that pops (`scale .4 → 1.15 → 1`, 0.35s) and contains a check that draws itself (`stroke-dasharray: 24`, dashoffset 24 → 0, 0.32s). Its text turns `--mute` (color transition 0.3s).

**D. Paged screens (First run, Learn)**
- The pages sit on one horizontal track: each page 342 wide with 48 between them, so one page step is 390. `transform: translateX(-page × 390 + dragX)` with a 0.38s `cubic-bezier(.2,.9,.25,1)` transition.
- The track follows the finger once a drag passes 8px (no transition while dragging). At the first and last page the drag is divided by 3 (rubber band).
- On release, a drag past 50px changes the page; otherwise it snaps back.
- Dots: 8px, with the active dot 24px wide. Width and background transition over 0.3s.

**E. Small touches (everywhere)**
- **Press:** all `a` and `button` get `transition: transform .14s ease, filter .14s ease` and `:active { transform: scale(.97); filter: brightness(1.12) }`. Exclude full-screen tap targets such as the sheet scrim.
- **Rise-in:** when a tab screen mounts (Progress, History, Session, 3D, Range start, Session plan, Summary, Library, Fault page, Drill detail), each top-level block of the scroll content animates `translateY(14px)`, opacity 0 → 1 over 0.45s `cubic-bezier(.2,.8,.2,1)`. Stagger 60ms per child (child 2 = 0.06s … child 9 = 0.48s). **The tab bar never animates.**
- **Pages:** jump between screens without a transition. The real app can add a native push/pop slide later; don't invent one now.

## 6. Data

Use the existing API in `web/src/api.js` and the engine output. Don't hard-code the prototype's sample numbers.

| Prototype item | Source |
|---|---|
| Fault phrase / technical name | The fault's short coach title, with the metric name as the small line. Add `SHORT_STEPS` and short titles to `swing/content.py` if they're missing. |
| Causes (Blocks / Hooks) | The fault's miss pattern |
| Position tiles and session rows | Per-phase scores and metrics from the session results |
| Ladder, doses, gear, swing thought, steps | `swing/practice.py` `LADDERS` (e.g. bag-at-impact: cue "Lead pocket into the bag.", dose "10 holds", gear club/bag/phone) |
| Bucket sizes | 35 / 70 / 100 plus arbitrary from "Other". `range.py` must accept any size from 10 to 200. |
| Pro names in 3D | The matched pros ("Brooke Henderson") |

## 7. Done when

- Every screen in section 3 matches its reference file side by side at 390×844: same copy, same order, same sizes.
- Every link in section 4 works, and the tab bar works on every tab screen.
- No swing frame is cropped anywhere.
- Only the 6 sizes and 2 weights, and only the tokens (plus the listed dark exceptions).
- The animations match section 5, and reduced motion turns them off.
- `npm run build` passes. Run `npm run build` before `bash app.sh`, because `app.sh` serves `web/dist`.
