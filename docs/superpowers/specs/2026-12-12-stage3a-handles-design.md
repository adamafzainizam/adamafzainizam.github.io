# Stage 3a: drag handles and measurement overlay

Date: 12 Dec 2026. Approved by Adam (head turn: "stop until reset"). Builds on
`2026-12-12-stage3-handles-and-expressions.md` (decisions) and
`2026-12-11-skull-hero-and-rail-design.md` (taste, copy and project rules).

## Intent

Let a visitor pose the skull: open the jaw, stretch the fangs, turn the head,
and see it measured like a technical drawing. The pose stays until reset, so
stage 5 (save as PNG) can export exactly what they made. The work section
stays easy to find without touching any of it.

## Goals

- Five handles: jaw, four fangs (UL, UR, LL, LR), plus one head-turn handle.
- Overlay in the site's white and red: dashed leaders, end ticks, callouts with
  live readouts.
  - Jaw: degrees opened past rest (rest 0.24 rad reads 0 deg).
  - Fang: tip-to-gumline length in mm (the model is life size, metres in the GLB).
  - Head: degrees left or right of straight ahead.
- Release keeps the pose. A reset button shows only while the pose differs from
  the default and puts everything back.
- Head turn: once dragged, the skull stops following the cursor, stops the idle
  sway and ignores touch turning, until reset (Adam's choice).

## Non-goals

- Expressions and the brow (stage 3b, needs a model re-export in Blender).
- Saving the pose between visits.
- Pitch control (the head handle turns left and right only).

## Anti-goals

- The page must not get harder to scroll on a phone, and the work must not get
  harder to find.
- No change to the default look before anyone touches a handle.

## Approaches

1. **DOM/SVG overlay over the canvas, positions projected from the 3D anchors
   each frame (picked).** Handles are real elements, so keyboard, focus, 44 px
   hit areas and screen readers come for free; lines stay crisp over the braille.
2. Draw the overlay inside the WebGL composite. Keeps everything in one canvas
   (and in stage 5's export) but needs hand-made hit testing and text
   rendering, and no keyboard path.
3. three.js CSS2DRenderer labels. Another vendored file and a second render
   loop for what a projection function and a few `transform`s already do.

Approach 1 also leaves stage 5 free to draw the overlay into the PNG later if
Adam wants it there.

## Design

- `skull.js` gains `api.anchors()`: screen positions (CSS px in the view) of the
  chin, crown, skull centre, each fang's gumline and tip, and the jaw hinge.
  It also exposes `api.setFangScale(key, s)` / `api.fangLength(key)` so length
  maths lives with the model.
- New `assets/js/handles.js` owns the overlay DOM, drags, keys and readouts. It
  is imported by `hero.js` only after the skull is live, so nothing new loads
  before the page is usable. The pure maths (clamps, drag to value, readouts)
  is in `assets/js/handle-math.js`, no DOM or three.js, so it runs under
  `node --test`.
- `hero.js` gains a held yaw: `null` means follow and sway as today; a number
  pins the head there (pitch eases to the reduced-motion pitch). It redraws the
  overlay after every frame and on demand when the loop is stopped (reduced
  motion, phone sleep).
- Markup: the overlay is a sibling of `.skull-view` in the same grid cell, so
  the view keeps `role="img"` and the handles are not hidden inside it. The
  overlay ignores the pointer except on handles and the reset button, so the
  chrome lens still follows the cursor.
- Handles are `role="slider"` elements with labels, `aria-valuetext` and
  arrow-key steps (jaw 2 deg, fang 1 mm, head 5 deg; Home resets that handle).
- Ranges: jaw 0.10..0.75 rad, fang scale 0.5x..1.8x, head yaw -1.3..0.7 rad
  (the base yaw plus or minus the touch range).
- Drag: jaw follows the pointer along its arc (pixels over the hinge-to-chin
  distance); a fang tip follows the pointer along the fang's on-screen axis;
  the head turns 0.006 rad per px, like touch turning.
- Visibility: overlay hidden until the pointer is over the stage or a handle has
  focus; stays shown while posed. On screens with no hover (phones) the handles
  always show, faintly, since there is no other way to find them.
- Touch: handles have `touch-action: none` and capture the pointer; everywhere
  else the stage keeps `pan-y`, so vertical swipes scroll the page.
- Reduced motion: handles work, values apply at once, one frame per change.
- No skull (still image or WebGL failed): no overlay.

## Left to the builder

Callout offsets, line weights and exact opacity, as long as they follow the
site palette (white ink, `--accent` red for the active handle), square
corners, Helvetica, lowercase copy with no em-dashes.

## Verification

- `node --test tools/check/*.test.mjs` for the maths.
- `tools/check/handles-checks.js` (playwright-cli, on the laptop: the cloud
  session cannot download a browser): handles appear only when live, drag
  changes the pose and the readout, release keeps it, held head stops follow,
  reset restores defaults and follow, keyboard steps, vertical touch swipe on the
  stage still scrolls, no console errors, no horizontal overflow at 390 px.
- A fresh reviewer reads the diff before it goes to Adam.
