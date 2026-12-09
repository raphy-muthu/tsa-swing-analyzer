# Drill diagrams: style redesign handoff

The app has 42 drills. Each one has a **right** drawing (✓) and a **wrong** drawing (✕) of a stick-figure
golfer, 83 SVGs in all ("New target every ball" has no wrong one). Redesign how they look.

Open `contact-sheet.html` to see all of them as they are now, with their captions.

## What's in this folder
| Path | What |
|---|---|
| `contact-sheet.html` | Every drill, right and wrong side by side, with the captions the app shows |
| `svg/` | The 83 current SVGs (`<drill>-right.svg`, `<drill>-wrong.svg`) |
| `in-app/` | Screenshots of where they appear: drills library, fault page ladder, drill detail, Learn ("What it looks like") and the Do screen |
| `pro_pose.json` | The pose data the figures are built from (see "How they're made") |

## How they're made (read this first)
The drawings aren't drawn by hand. `swing/diagrams.py` generates them from **real pro positions**:
the median of 193 tour swings at 8 moments (address, toe_up, mid_backswing, top, mid_downswing, impact,
mid_follow, finish), stored in `pro_pose.json` as 33 MediaPipe body points. The "wrong" figure is the
same body with the fault applied (stood up, hips pushed in, elbow flying...). Props and markers are drawn on top.

So **hand back a style, not 83 redrawn pictures.** I'll port the style into the generator and all 83
redraw at once. The body positions stay true to tour data. Changing the body's *shape* is fine,
such as a different head, a torso shape, feet or joint dots, but it has to hang off those points.

- View: down the line (camera behind the golfer, looking at the target). The golfer faces **right**
  (+x) and is right-handed. The ball is to the right of the feet.
- Units: 1 unit = torso length (mid-hip to mid-shoulder). The figure is about 3.3 units tall. y points down.
- Every SVG has a fixed aspect ratio of **0.82** (width / height), so panels line up.

## Where they appear
| Place | Size | Notes |
|---|---|---|
| Drill row thumbnail (`.d-thumb`) | 60×60 tile, image 52×52 | The right drawing only. **The hardest case: labels are unreadable here.** |
| Fault page drill list | about 104×104 inside a 116-high panel | Right only |
| Drill detail: right/wrong pair | about 170 wide each | The wrong panel has a 2px `--bad` ring; captions sit below in `--good` / `--bad` |
| Learn page 2, "What it looks like" | larger pair | First time a drill appears in a range session |
| Do screen (at the range) | large | Read in bright sun at arm's length, mid-practice |
| Progress | 100×130 to 150×260 | `bag-at-impact` as an example drawing |

Panel background: `--frame` = `oklch(0.24 0.01 160)` (dark green-grey) in the Daylight UI. The rest of the app is
light (`--bg` `oklch(0.97 0.006 95)`). Daylight tokens are in `docs/design/prototype/HANDOFF.md` section 1.
The drawings could move to a light panel if that reads better; that's a design call.

## Elements (current style)
Sizes are in torso units. On a 52 px thumbnail, 1 unit ≈ 12 px. On the detail page, 1 unit ≈ 40 px.

| Element | Now | Used in |
|---|---|---|
| Body | `#e7e9ec` lines, width .07, round caps. Bones: shoulders, arms, torso sides, hips, legs, feet. | all |
| Head | Circle outline r .15 plus a neck line | all |
| Ground | `#5b6470` line, width .03, across the panel | all |
| Club | `#c9a16a` line, width .05, butt caps | most |
| Clubhead | `#c9a16a` rounded rect .2 × .07 (tilted when toe-up) | setup, plane drills |
| Grip end | `#c9a16a` dot r .085 with a dark ring | hip crease |
| Ball / tee | White dot r .055; tee = short white line under it | many |
| Golf bag | Brown-filled rounded rect with a lip; dashed outline = "where the bag was" (feel drills) | bag drills |
| Headcover | `#7aa2f7` (blue) ellipse; "falling" adds two blue lines under it | headcover drills |
| Flags | Grey pole with an amber pennant | new target |
| Check marker | Green (right) or red (wrong) dot at the joint to watch | most |
| Plumb / aim line | Dashed green or red line (straight down, or from the grip end to the ball) | setup, plane drills |
| Gap bracket | Short bracket showing a distance ("1 hand", "2+ hands") | hang, bag drills |
| Motion arrow | Amber `#f5b14a` curved arrow (red when it shows the fault) | many |
| Ring | Red circle around a prop that gets hit | plane headcover drills |
| Label | Bold text, .14 units, centered, amber, green or red | many |

Colors now: good `#6ee7a8`, bad `#f87171`, warn `#f5b14a`, prop `#c9a16a`, body `#e7e9ec`, ground `#5b6470`.

## Known problems to solve
1. **Labels are tiny.** .14 units is about 2 px on a thumbnail and 6 px on the detail page. Should thumbnails drop labels?
2. **Right vs. wrong is mostly green vs. red**, which is hard for colorblind golfers. The figures need another cue too.
3. **Many drawings look alike.** For example, all the swing-plane drills are the same pose and differ only by the prop and the aim line.
4. **The colors predate the Daylight UI** and don't use the app's tokens.
5. **Nothing shows which way the golfer faces** except the club and the ball.

## What to hand back
1. **A style spec:** for every element in the table above, give the stroke, fill, width, caps, radius,
   font and color (a token if possible). Give sizes in torso units or as ratios of the body line width.
   Say which elements to drop at thumbnail size.
2. **Six sample drills redrawn** in the new style, right and wrong, as SVG (or `.dc.html` like the
   prototype). Together they cover every element:
   `club-on-the-hip-crease`, `bag-at-impact`, `headcover-at-the-top`, `club-across-the-shoulders`,
   `headcover-outside-the-ball`, `new-target-every-ball`.
   Show each one at thumbnail size (52 px) and at detail size (170 px wide).
3. Any change to the panel itself (background, ring, caption style).

Rules that stay:
- Drills use only common gear: club, balls, tees, golf bag, headcover/towel, phone.
  No alignment sticks, walls or chairs.
- Down-the-line view only.
- Captions stay short (they're in the table below and are separate text, not part of the SVG).

## All drills
| Drill | ✓ Right caption | ✕ Wrong caption |
|---|---|---|
| `club-on-the-hip-crease` | Chest over the toes | Chest back over the heels |
| `setup-reps` | Club sole flat, arms hang | Reaching: club toe in the air |
| `setup-then-hit` | Same setup every ball | Setup drifts as you rush |
| `hang-and-grip` | One hand between grip and thighs | Reaching: two hands fit |
| `tee-where-the-club-lands` | Club drops straight down to the tee | Shuffling feet to reach the ball |
| `hang-then-hit` | Same gap every ball | The gap grows |
| `bag-on-the-trail-pocket` | Trail pocket stays on the bag | Came off the bag and stood up |
| `ball-under-the-trail-foot` | Trail knee keeps its flex | Trail leg straightens |
| `trail-pocket-feel-70-swings` | Turn back where the bag was | Standing up out of it |
| `headcover-at-the-top` | Headcover pinned at the top | Elbow flies, headcover drops |
| `headcover-half-swings` | Pinned halfway back | Drops in the backswing |
| `headcover-feel-70-swings` | Elbow stays in front | Elbow flies behind |
| `bag-at-impact` | Backside stays on the bag | Hips move toward the ball |
| `bag-half-swings` | Brushes the bag through | Comes off the bag early |
| `bag-feel-70-swings` | Hips turn back, not in | Hips push in |
| `club-on-the-cap` | Head stays under the grip | Head pushes the club up |
| `feet-together` | Balanced finish | Stumbles toward the ball |
| `watch-the-tee-70-swings` | Eyes on the tee past impact | Looks up early |
| `new-target-every-ball` | One shot, one target | (none) |
| `club-down-the-spine` | Three touches on the club | Head and back come off |
| `hinge-first-then-soften` | Knees just soft | Sitting into a squat |
| `kneecaps-over-the-laces` | Kneecaps over the laces | Knees locked |
| `club-across-the-shoulders` | Club points at the ball | Points at your feet: dipped |
| `tall-turn-half-swings` | Head stays at the line | Head dips below it |
| `tall-turn-70-swings` | Same height at the top | Dips down |
| `trail-knee-stays-put` | Knee stays over the ball | Knee caves in |
| `firm-trail-knee-half-swings` | Knee holds its flex | Knee caves in |
| `post-up-at-impact` | Lead leg straightens | Squatting through impact |
| `post-up-half-swings` | Finish up on the lead leg | Stays low |
| `post-up-feel-70-swings` | Up and through | Down and stuck |
| `finish-tall` | Tall, facing the target | Falling back |
| `step-through-half-swings` | Trail foot steps through | Weight stays back |
| `finish-tall-70-swings` | Hold it, facing the target | Falls back |
| `grip-end-at-the-ball` | Grip end points at the ball | Points at your toes: steep |
| `headcover-outside-the-ball` | Club comes from inside, misses it | Over the top into the cover |
| `club-drops-behind-you-70-swings` | Club drops behind you | Over the top |
| `headcover-inside-the-ball` | Hands in front, misses it | Stuck inside, hits the cover |
| `hands-in-front-70-swings` | Hands in front of the chest | Stuck behind you |
| `grip-end-at-the-ball-going-back` | Grip end at the ball | Points away from the ball |
| `roll-the-ball-back` | Low and on the line | Picked up steep |
| `headcover-behind-inside` | Clubhead goes over it | Whips inside into it |
| `halfway-back-feel-70-swings` | Grip end at the ball | Off the line |
