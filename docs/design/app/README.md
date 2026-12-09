# Design brief: polish the whole Swing Analyzer app

For Claude Design. This replaces nothing: v6 is the base. Polish it into one consistent, finished app.

**Please return:** an HTML prototype of every screen listed below (phone, 375 px, dark first, with light mode),
plus a README that lists, per screen, what changed and why, and any new components or tokens. Same format as
the v6 handoff, so it can be built screen by screen.

**Attach:** this folder (29 screenshots), `web/src/styles.css` (tokens) and `docs/design/see3d/README.md`
(the 3D brief, which this one includes by reference).

---

## 1. The product in one paragraph

A golfer films one or two swings from behind (down the line) on their phone at the range. The app measures
13 body positions against 193 tour swings, picks the one fault to work on first, and turns the bucket of balls
into a coached session: warm-up → drills (Hold → Slow → 70% → Full) → one check swing (the retest) → targets
→ holes. It's for **any golfer**, using only a club, balls, tees, a golf bag, a headcover or towel, and the phone.

**New since v6:**
- Each swing is matched to the 5 tour pros who swing most like the golfer (from a 3D pose), and scored
  against those pros' ranges, so swing style isn't called a fault.
- **See it in 3D** shows the fault as a 3D stick figure next to a matched pro.

## 2. Principles (keep these)

- **One thing to fix.** Every screen points at the current fault. Don't show the golfer everything at once.
- **Coach, not report.** Second person, short sentences. Cues are 6 words or fewer and point outside the body
  ("Lead pocket into the bag").
- **Glanceable at the range.** The Do screen is read at arm's length, outdoors, between shots, with a glove on.
- **No per-ball logging.** The drill's prop is the feedback. There's one optional "How did that feel?" per
  block. The check swing is the real retest.
- **Honest numbers.** Scores come from the 2D photo measurements. The 3D shows, it doesn't grade.
- **Visuals from pose data, not filmed demos**: the photo overlay and right/wrong stick-figure diagrams.

## 3. Map of the app

```
Tabs:  Progress            Range                         Drills
       │                   │                             │
       ├ Session (date)    ├ Start (film / earlier)      ├ Library (6 fault families)
       │  ├ Positions      ├ Analyzing                   ├ Fault page (overlay, chips, ladder, Practice this)
       │  └ Swings → Swing ├ Overview (timeline)         └ Drill detail
       ├ See it in 3D      ├ Learn (4 pages, 1st time)
       └ New session       ├ Do  (+ How to, Feel sheet)
         (full analysis)   ├ Check swing
                           └ Summary
```
Old screens being removed (don't design): Practice, PracticeRun, CheckIn, BodyCheck, the `#/3d` explorer and
the `#/v2` compare (screenshot 29 is kept for ideas only).

## 4. Screen by screen

Numbers refer to screenshots in this folder.

### Progress (01–03)
Top to bottom:
- Date and swing count.
- "New session ready" banner.
- Overall score ring.
- "Up from 4 on Nov 3".
- **Work on this first** card: the fault headline, "Judged against pros who swing like you: …", "See it in 3D ›",
  and two buttons, Start a range session (primary) and Drills.
- Sessions bar chart.
- Swing positions: Setup / Top / Impact rows with a score mark and a thin bar.
- Two link cards: Full analysis and Drill library.

Polish:
- The Work-on-this-first card now holds 5 things. Sort out its hierarchy: headline → why it matters
  (one line) → primary action. The match line and the 3D link are secondary.
- "Full analysis" and "Drill library" repeat other parts of the app (the Drills tab, Range → film). Merge or drop them.
- The empty state (no swings yet) and the "analyzing…" state for this screen.

### Session (04–06) and Swing (07)
A smaller ring, then the headline, then a Positions | Swings segment. Positions shows Setup / Top / Impact tiles,
the phase photo with the skeleton, and the measurement rows. Each row has a range bar and text like
"You +0.28, pros −0.07 to +0.08", a "was 3" note and "Drills for this". Swing (07) is the same, for one swing.

Polish:
- **Raw units mean nothing to a golfer.** +0.28 is in torso lengths. Show words ("hips move 3 in toward the ball,
  pros barely move") or a picture, and keep the number secondary or behind a tap.
- The photo is the best thing on the page and sits below the fold. Lead with it.
- Session vs Swing: when should a golfer ever open a single swing? Maybe fold it into Session.

### Range: Start (08), Overview (09–10, 19)
Start: Film new swings | Use earlier swings, bucket size (35/70/100), Build my session.
Overview: the fault title with a score badge, a photo-overlay card, "Goal: early extension to 3 on the check
swing", then a vertical timeline of blocks. Each block has a level chip (Hold/Slow/70%/Full) and a ball count. The check
swing is a diamond with Pass → / Not yet → outcomes. A sticky "Start: <block>" button sits at the bottom.

Polish:
- The title collides with the glow and the score badge at the top (09).
- Hold blocks say "0 balls". Use "10 holds" or "no balls".
- The timeline is long and the sticky button covers the last rows. Find a compact form showing where you
  are, what's next and how long is left (70 balls ≈ 46 min).
- The goal line ("early extension to 3") reads like engineering. Say it as a coach would.

### Range: Learn (11–14)
Four pages, shown the first time a drill appears:
1. **Why**: the fault headline, your photo overlay and one line of cost.
2. **What it looks like**: right/wrong stick figures.
3. **Do it**: rep count, gear chips, 3 steps and a small diagram.
4. **How you'll know**: Got it / Lost it, and the swing thought. Ends with "Start · 10 holds".

Polish: good structure. Tighten the type scale, and make the right/wrong diagrams bigger with readable labels
(the in-figure labels are tiny, 12). Page dots plus Next is fine. Consider swipe.

### Range: Do (15–17) and Feel sheet (18)
The glance screen: a black screen with a huge cue in quotes. Under it are the right/wrong diagrams (drill blocks), the
rep or ball count, "How to ⌄" (opens 3 steps plus Full walkthrough), the "Light screen" toggle, and
"Done, next block". There's a segmented progress bar at the top ("2 of 7") and an ✕.
The feel sheet asks "How did that feel?": Rarely / About half / Mostly / Skip.

Polish:
- This is the most important screen. Test readability outdoors. "Light screen" (black on white) vs
  white on black is still an open question, so design both and make the switch a real control, not an underlined link.
- The feel sheet doesn't say *what* felt right. Repeat the cue ("Lead pocket into the bag: how often?").
- Big touch targets, nothing near the screen edges (glove, sweaty hands).

### Range: Check swing (20) and Summary (not captured)
Check: "One normal swing. We'll measure early extension only." There's a large dashed empty frame with filming
tips and a "Film check swing" button. After filming, a result appears: pass or not yet, a before → after
score mark, and a "You vs pro" photo.
The **Summary** is only shown at the end of a session, so it isn't captured. It has:
- The date and balls used.
- A title: "Goal reached: early extension to 3." or "Not yet. Early extension is still 6."
- A before → after card.
- "Blocks played" with feel notes.
- "Next time starts at <level>".
- Done, and "See this fault's drills".

Polish:
- The check screen is mostly empty box. Use the space to show the phone setup (where to put it, the
  framing) as a diagram.
- Design the result moment (pass and not yet) as the payoff of the session.
- The summary should feel like an end-of-round card: proud on a pass, encouraging on "not yet", with a clear
  next step.

### Drills: Library (21), Fault page (22–23), Drill detail (24–25)
- **Library:** 6 families, each with a thumbnail, the measurements it covers and a score mark.
- **Fault page:**
  - The photo overlay with its legend, the "what to look at" line and "See it in 3D ›".
  - Measurement chips with scores.
  - "Your ladder" (Hold → Slow → 70% → Full, "start here"), then drill tiles.
  - "Other drills for this fault".
  - A sticky bar with Practice this and S | M | L.
- **Drill detail:**
  - Right/wrong diagrams.
  - Do it: gear chips, the rep count, 3 numbered steps.
  - How you'll know: Got it / Lost it.
  - The swing-thought card.

Polish:
- Thumbnails in the library are too small to read. Make them bigger or drop them.
- "S | M | L" next to Practice this isn't explained. It's the bucket size, so say so or move it into the flow.
- The ladder is nice. Make the current level and the drills under it read as one unit.

### See it in 3D (26–27)
See `docs/design/see3d/README.md`. Since then:
- The fault headline sits at the top.
- The ghost is the **closest matching pro** (e.g. Brooke Henderson).
- Chips switch between the 5 matched pros or "Typical pro".
- The caption explains the matching.

### New session / full analysis (28)
"Driver, down the line": How to record, Choose clips ("About 10 slo-mo swings"), toggles for "First clip is the
clap" and "Next clip is the practice swing", Launch monitor CSV, More options.

Polish:
- This is the power-user path (a calibrated session of ~10 swings) and it reads like settings. The range flow
  (1–2 swings) is the normal path. Decide how the two relate: one "Film" entry with a quick/full choice?
- The clap and practice-swing toggles are technical. Put them under More options with plain explanations.

## 5. App-wide decisions I want made

1. **Score direction.** Scores are 1–10 where **lower is better** (1–3 pro range, 4–6 unusual, 7–10 far off).
   The ring fills *more* for better scores, the bar chart is *taller* for better, and the text says "Up from 4"
   when the swing got worse. That's three different metaphors. Pick one clear model. Options:
   - Keep 1–10 but always pair the number with a word (Pro range / Unusual / Far off).
   - Flip the display so higher is better.
   - Drop the overall number and lead with the fault.
2. **Score marks.** Circle = good, square = unusual, double square = far off. Keep this or simplify it, but
   use it the same way everywhere (rows, tiles, chips, badges).
3. **"Typical pro" vs "pros who swing like you".** The photo overlay still draws the median of 193 pros, while
   scoring and the 3D use the 5 matched pros. Decide the words and the visual that tie these together.
4. **Navigation and back.** There are three back styles today: "< Progress" in a nav bar, "‹ Drills" as a text
   link and "‹ Back" as a button. Use one. Decide which screens hide the tab bar (Do and Learn already go full screen).
5. **Type scale and spacing.** Large titles, headlines, body, small/muted. Tighten them into a documented
   scale. Numbers use `--round`.
6. **States for every screen:** loading, empty (first run), analyzing (~30 s per swing), error ("couldn't read
   your swings: film from behind on the target line…"), offline or server not running, and the stale-version banner.
7. **Light mode.** The tokens exist. Check every screen, including the photo overlays and the 3D stage.
8. **Motion.** Ring fill, block-done transitions and the check-swing result. Keep it quick and purposeful, and respect
   reduced motion.
9. **First run.** Nothing explains the app on first launch. Design a 2–3 screen intro plus filming
   instructions (the most common failure is bad framing).

## 6. Constraints

- **Tokens:** OKLCH in `web/src/styles.css`, dark default. Key values:
  `--bg oklch(0.165 0.01 165)`, `--ink oklch(0.96 0.005 150)`, `--mute oklch(0.74 0.012 155)`,
  `--good oklch(0.8 0.14 155)`, `--warn oklch(0.83 0.13 80)`, `--bad oklch(0.72 0.17 28)`, `--flag #F4C542`.
  The fonts are SF Pro / system, and `--round` for numbers.
- **Phone web app** (React, served from the golfer's computer for now). 375 px first; it must not break at
  320 or in landscape. It also runs as an installed home-screen app.
- **Gear rule:** drills may only use a club, balls, tees, a golf bag, a headcover or towel, and the phone.
  No alignment sticks, walls or chairs, in any illustration either.
- **Content:** drill steps are 3 lines, cues are 6 words or fewer, second person. Content lives in
  `swing/content.py`, so the design can restyle it, but not depend on longer text.
- **Don't change these decisions:**
  - Down-the-line camera only.
  - One focus fault.
  - The 4-rung ladder.
  - The check swing as the retest.
  - Learn shows once per drill.
  - No per-ball logging.

## 7. Priority

1. The Do screen, the Feel sheet and the check swing result (they're used at the range).
2. Progress and the Range overview (the daily entry points).
3. Score direction and score marks, app-wide (decision 1–2).
4. The Fault page, Drill detail and Learn.
5. Session/Swing, See it in 3D, New session, first run and states.

## 8. Screenshots

| # | File | Screen |
|---|---|---|
| 01–03 | progress-top / middle / bottom | Progress tab |
| 04–05 | session-positions / measurements | Session → Positions |
| 06 | session-swings | Session → Swings |
| 07 | swing-detail | One swing |
| 08 | range-start | Range → Start |
| 09–10 | range-overview / bottom | Range → Overview (timeline) |
| 11–14 | learn-1…4 | Learn: why, looks like, do it, how you'll know |
| 15 | do-warmup | Do: warm-up |
| 16 | do-drill | Do: drill block with diagrams |
| 17 | do-howto | Do: How to open |
| 18 | feel-sheet | How did that feel? |
| 19 | range-overview-at-check | Overview with the check swing next |
| 20 | check-swing | Check swing, before filming |
| 21 | drills-library | Drills tab |
| 22–23 | fault-page-top / ladder | Fault page |
| 24–25 | drill-detail-top / bottom | Drill detail |
| 26–27 | see3d / see3d-pros | See it in 3D, matched pros |
| 28 | new-session | New session (full analysis) |
| 29 | reference-v2-compare | The dad's 3D compare (ideas only) |

The screenshots show Troy's swing from Nov 21 (overall 9, early extension).
