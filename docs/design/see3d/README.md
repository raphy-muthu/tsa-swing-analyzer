# Design brief: "See it in 3D"

For Claude Design. Please return an HTML prototype and a README, as with the v6 handoff. Attach this
folder's screenshots. Paste `web/src/styles.css` (tokens at the top) if the design system isn't already loaded.

## What it is

Swing Analyzer finds your biggest fault from a down-the-line phone video, then coaches a range session around it.
"See it in 3D" lets you see that fault as a body in space instead of a single photo. It shows your swing as a
3D stick figure, with a typical tour pro drawn in your body size on top of you as a translucent ghost.

- It **shows** the fault. It doesn't score it. Scores still come from the 2D photo measurements, and the 3D
  must never look like a second grade.
- It opens **paused at the moment the fault is measured** (address, top or impact). Only the joints that
  fault is about are coloured.
- It's built from one camera, so depth is an estimate. The UI should be honest about that without
  sounding broken.

## Where it lives (entry points)

There's no tab for it. It appears where the coaching is:

1. **Progress → "Work on this first" card**: a text link "See it in 3D ›" under the headline
   (screenshot 3).
2. **Drills → fault page**: a text link under the photo overlay and its caption (screenshot 4).

Both open one full screen (`#/see3d/<session>?metric=<metric>`). Back returns to where you came from.

## The screen today (screenshots 1–2)

Top to bottom:
- "‹ Back", then the large title "See it in 3D".
- **3D stage** (rounded card, about half the screen height). Drag rotates the view and pinch zooms.
  - You: light grey solid stick figure. The fault's joints are coloured green, yellow or red by how far
    they are from the pro's.
  - Pro: translucent green ghost.
  - Yellow lines join each fault joint to the pro's matching joint.
  - Legend chips top-left ("You", "Typical pro"). A heat key at the bottom-left: close / off / far off.
- **Camera segmented control**: Behind (down the line, like the video), Face-on, Above.
- **Transport**: play button, scrub bar, and tick buttons Address / Top / Impact / Finish. The fault's
  moment is highlighted. Plays at half speed and loops with a short hold on the finish.
- **Caption**: "Coloured: your hips. Green ghost: a typical tour pro (median of N), drawn in your body
  size. Built from one camera, so depth is an estimate…"

It works, but it's a dev screen. It needs real design.

## What I want designed

1. **Say what to look at.** Right now the screen doesn't tell you what the fault is. Put the fault's
   headline at the top (e.g. "Your hips thrust toward the ball through impact.") with one line of what to
   watch, like the photo overlay's "Dashed line = where your hips were at address."
2. **The stage.** Make the fault obvious at a glance: colours, ghost style, the joining lines, maybe a
   motion trail for the fault joint (e.g. the hip path address → impact). Pick the best default camera per
   fault. Behind suits most faults; face-on may suit head and hip sway.
3. **Transport.** Should it open paused on the fault moment, or play once and stop there? Add a speed
   control (½× and ¼× exist in the compare screen)? Should there be a step-a-frame option?
4. **The entry points.** Is a text link right, or should it be a small 3D thumbnail or animated card? It
   must not compete with "Start a range session", which is the main action.
5. **Honesty line.** Short, calm wording for "one camera, depth is estimated". Maybe an ⓘ sheet instead
   of a paragraph.
6. **States.**
   - Loading: the 3D files are about 150 KB, plus a ~100 KB pro file fetched once.
   - No 3D for this session (older sessions): the entry link is hidden today. Should there be an
     "Analyze again to get 3D" option?
   - Phone in landscape.
   - Light mode. The app has light and dark tokens; the 3D stage is dark-only today.
7. **Range "Do" screen (optional idea).** A tiny looping 3D of the pro's move for the current drill. Only if it
   fits the glance-screen rules (big, black-on-white, readable at arm's length).

## Constraints

- **Design system v6**: OKLCH tokens in `web/src/styles.css`, dark by default. Key ones:
  `--bg oklch(0.165 0.01 165)`, `--ink oklch(0.96 0.005 150)`, `--mute oklch(0.74 0.012 155)`,
  `--good oklch(0.8 0.14 155)`, `--warn oklch(0.83 0.13 80)`, `--bad oklch(0.72 0.17 28)`, `--flag #F4C542`.
  The fonts are SF Pro / system, and `--round` for numbers.
- **Phone first**: 375 px wide, one hand, often outdoors at the range.
- **3D is three.js** (`web/src/v2/rig.js`): bones are cylinders, joints are spheres, the head is a sphere.
  Colours, opacity and thickness can change freely. A body mesh isn't available in this version: the
  mesh in the dad's compare screen needs a GPU pipeline and a licensed body model.
- **No new numbers.** No "19 cm off" headlines. Words and colours only, so the 3D never contradicts the score.
- Copy rules from the rest of the app: second person, short, external-focus cues (≤6 words).

## Data the screen has

For every analyzed swing (from `swing/world.py`):
- 33 MediaPipe joints per frame (metres, levelled on the feet, right-handed; lefties are mirrored).
- Events: address, top, impact, finish.

Reference: `data/pro_3d.json`, the median of N GolfDB pros on the same clock, rebuilt in your bone lengths.

Per fault, it knows the moment (address / top / impact), the joints involved, and the fault's headline and
"what to look at" line. It can compute any joint's distance from the pro at any moment and the path of any
joint over the swing.

| Fault (metric) | Moment | Joints shown |
|---|---|---|
| hip_bend, spine_change_top / _impact | address / top / impact | shoulders + hips (spine) |
| knee_bend | address | knees |
| hip_depth, early_extension | address / impact | hips |
| chest_over_toes | address | shoulders |
| hand_reach, hand_height | address | hands |
| trail_elbow_top | top | trail elbow |
| trail_knee_change_top | top | trail knee |
| head_rise_impact, head_toward_ball_impact | impact | head |

## Reference

Screenshot 5 is the dad's experimental compare screen (`#/v2`). It shows a richer layout: a big
number card, arc overlay, a per-joint panel and more camera views. Borrow ideas freely, but keep the coaching
version simpler: one fault and one thing to watch.

## Screenshots

1. `1-see3d-behind-impact.jpg`: current screen, Behind view, early extension at impact
2. `2-see3d-faceon-impact.jpg`: same, Face-on view
3. `3-progress-entry.jpg`: entry link on the Progress card
4. `4-fault-page-entry.jpg`: entry link on the fault page (not published: shows a real swing photo)
5. `5-reference-dads-compare.jpg`: dad's compare screen, for reference (not published: personal details)
