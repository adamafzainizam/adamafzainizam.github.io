# Handoff: playground portfolio

Last updated 23 Dec 2026. Stage 3b (expressions), the all-chrome skull, stage 4 (drum machine) and stage 7 (blueprint mode) are merged into `playground` and `main` and live. Pushing `main` deploys the live site; push it only when Adam says so.

## Where things stand

- **Blueprint mode, stage 7 (23 Dec), live:** the header button redraws the page as a technical drawing (`html[data-look="blueprint"]`), with the skull as plan, front and right side views on its own canvas and one jaw handle. Always starts in chrome, on purpose. The drawing code downloads on hover or focus and is built on the click; a click waits at most 500 ms for it, then shows the still (`skull-drawing.webp`) until the drawing is ready. Reviewed once, all findings fixed. Tried in Chrome, and by the reviewer (before the fixes) in Firefox and WebKitGTK. Not yet seen on a real iPhone.
- **Drum machine, stage 4 (23 Dec), live:** an easter egg below the footer, past an empty stretch (`padding-top: 60svh`), with nothing linking to it. Adam's choice; it was first right under the hero and felt too much like a core part of the site. A 4 by 16 step sequencer (kick, snare, hat, bass) with chrome pads. It does not drive the skull, which cannot be seen from there; the music stops when the pads leave the screen. Turned down on the way: a tilted 3D macropad (looked like its reference), fangs or teeth as keys (overkill, hard to click). Not yet done: Adam's ears on the sounds, a real phone.
- **Chrome skull (23 Dec), live:** the braille-dot shader and the cursor lens are gone; the whole skull is chrome. Studio panels: `studioEnv()` in `studio.js` (shared with the pads); the rest: `SKULL_TUNING`. Bone, teeth and fangs all share one chrome (Adam's choice). `lowerQuality()` drops detail when frames stay over 42 ms (no GPU). `api.pulse()` now brightens the chrome (nothing uses it now); `api.setLens` is gone; `toImage` takes only width and height. The page's background dot field stays and now also responds to the cursor over the skull. Older notes about dots, `cell` or the lens describe the previous look.

- Stage 1 (braille skull hero), stage 2 (pinned project rail) and stage 3a (drag handles + measurement overlay): built and live.
- Browser checks run on the laptop on 13 Dec. Fixed then: hidden handle labels widening the page after a narrow resize.
- Work section: one rail of six (draftdrill, Ohrin, applicable, NiMana, GMI Prospect, Campus Marketplace), each labelled web, ai or mobile. Below 75rem the strip is three per row. Subsections per field were considered and turned down; revisit with three solid AI projects.
- Panel images for applicable (real `claims_check.py` output) and GMI Prospect (three screenshots from its public repo) were generated; `object-fit: contain` on #0a0e16.
- `handlesInsideView` used to fail now and then: the browser reports a 44 px handle as 43.99994. The check now allows for it. `live` in `hero-checks.js` reads false.
- Stage 3b (expressions): built, Adam is happy with it (not yet seen on a phone). Picker under the skull: angry (default), neutral, sad, confused, suspicious. The GLB brow is now neutral and the vertex shader moves it (`BROW` in `skull-shaders.js`; presets in `expressions.js`, in mm). Angry matches the old baked model: positions within 0.11 mm, about 1% of drawn pixels differ (normals). Jaw and fangs do not change with the expression, and reset also goes back to angry. A face alone does not show the reset button.
- Stage 5 (save as PNG): shelved by Adam, 23 Dec; nobody would really use it. Stage 6: not started. Adam checked the five-project version on a phone: looks good (GMI Prospect not yet seen on one). Stage 3a's review-fix commit has not had a second review.

Preview: `python3 -m http.server 4000 --bind 127.0.0.1 --directory ~/Documents/adamafzainizam.github.io`, then http://127.0.0.1:4000/

## Fangs: fixed (12 Dec)

Lowers moved onto the measured canine (18 deg), old canines carved into the fangs, roots flared into the bone (`carve()`, `eminence()` in `site_skull.py`). GLB contract passes (1.17 MB), the still regenerated (now `skull-still.webp`). Adam has not yet looked at it live. Keep the four `Fang_*` objects with origins at the gumline (stage 3 drags them).

Also fixed: a rail race where a strip click soon after a wheel notch could be dragged back by a leftover snap timer (`jumping` guard in `rail.js`).

## Next up

1. Stage 6 (chrome shards) is the only one left. Design chat first.

Stage 3a design: `docs/superpowers/specs/2026-12-12-stage3a-handles-design.md`, plan: `docs/superpowers/plans/2026-12-12-stage3a-handles.md`. Decisions: once the head is dragged it stops following the cursor until reset; the pose stays on release; Home resets one handle; Up/Right raise a value (Up opens the jaw); on phones the handles show faintly and lines/readouts wait for a touch.

## Continuing from a phone (checked 12 Dec, not yet tried)

- Official docs: in the Claude app's **Code** tab pick `adamafzainizam/adamafzainizam.github.io`, branch `playground`, and say "read docs/HANDOFF.md and continue". Connect GitHub at claude.ai/code first if asked. Claude Duet's help page says it can start Claude Code sessions but does not mention GitHub.
- A cloud session does not have the laptop's skills, Blender or open browser. Stage 3a (handles + overlay) needs no model rebuild; 3b does (Blender), so leave it for the laptop.
- Do not copy skills into this repo: it is public.

## Remaining stages

Each gets a short design chat and Adam's OK before building.

3. **Drag handles and measurement overlay.** Handles on jaw and fangs with live readouts; overlay like a technical drawing (dashed lines, ticks, callouts). Hooks: `api.jaw` (rotation.x, rest 0.24, positive opens), `api.fangs.{upperL,upperR,lowerL,lowerR}`. Skills: threejs-interaction, apple-design (drag and spring feel), img2threejs only if modelling from a reference image.
4. **Beat pad.** Done, see above.
5. **Save as PNG.** Shelved, see above. Do not build unless Adam brings it back.
6. **Chrome shards.** Orbit the skull, one per project; clicking jumps to it. Hook: `jumpTo(index | id)` from `assets/js/rail.js`. Skills: threejs-interaction, apple-design.
7. **Blueprint mode.** Done, see above.

Extra visuals, any stage: algorithmic-art.

`skullReady` (from `assets/js/hero.js`) resolves to the skull API, or null if only the still is shown.

## How Adam wants this run

- Main session on Sonnet talks to him and does routine building. Spawn subagents with model "opus" for design/plan, shader and hard 3D or maths, a fresh reviewer per stage, and any bug failed twice. Never two agents editing `index.html`. Check their work before calling it done.
- Taste, copy rules and project rules: see `docs/superpowers/specs/2026-12-11-skull-hero-and-rail-design.md`.
- Preview locally and check screenshots; his Chrome can't be resized (390px iframe or playwright-cli).

## Code map

- `assets/js/handles.js` the overlay (handles, lines, callouts, reset), loaded by hero.js once the skull is live. `handle-math.js` limits, drag maths, readouts and `layoutHandles()` (where every handle and callout goes, so nothing overlaps). Skull API gained `anchors()`, `fangLength`, `fangBaseMm`, `fangScale`, `setFangScale`, `jawRest`.
- `assets/js/hero.js` input, motion, lazy load, fallback. `skull.js` + `skull-shaders.js` rendering (`SKULL_TUNING`). `rail.js` rail.
- `assets/js/beat-pad.js` the drum machine: real buttons in a CSS grid, with the 3D pads placed from the buttons' positions, so clicks always match (never tilt or move the pads with the cursor). `beat-math.js` pattern, timing, arrow keys; `beat-audio.js` the synth kit and clock.
- `assets/js/blueprint.js` the button, page sizes and the change of look; `blueprint-skull.js` the three views and jaw handle; `blueprint-math.js` layout and SVG lines. The look itself is CSS in `index.html`.
- Plan for stages 1-2: `docs/superpowers/plans/2026-12-11-skull-hero-and-rail.md`. Deviations from it: jaw rest 0.24, yaw -0.3, longer fangs, three.js left unminified.

## Checks

Run the browser checks one at a time: software WebGL is slow with the chrome skull, and timed checks can fail. The reliable way is the real GPU: `playwright-cli open --config=tools/check/gpu.json`.

No browser needed: `node --test tools/check/*.test.mjs` (handle maths, anchors on the real model, and the layout across sizes and poses). Note `node --test tools/check/` does not work on Node 22.

`playwright-cli run-code "$(cat tools/check/<file>.js)"` with the server running, in a fresh browser session each time.
- `hero-checks.js`: the "live" and "touchTurn" results can read false only because software WebGL is slow.
- `rail-checks.js`: `short: false` is expected (1280x640 is pinned on purpose); one ERR_FAILED is the deliberately blocked model.
- `rail-regressions.js`: slow wheel, click during snap, resize keeps place, fit at laptop sizes.
- `handles-checks.js`: stage 3a (hidden at rest, hover/focus show, each handle on top, drags, head hold, reset, keys, resize, context loss, reduced motion).
- `expressions-checks.js`: stage 3b (default, all five differ, angry comes back exactly, keys, layout at four widths, reduced motion, no skull).
- `beat-checks.js`: stage 4 (below the footer, loads late, pads match buttons, timing, drag, undo, keys, audio levels, phone, reduced motion, no WebGL).
- `blueprint-checks.js`: stage 7 (what is drawn, jaw, layout across widths, slow or failed download, lost graphics, forced colours, reduced motion).
- `node tools/check/glb-contract.mjs assets/models/skull.glb --final`: the model, including that its brow is neutral.
- `tools/check/skull.html`: `window.runChecks()` for the renderer.

## Known minor issues

- For about ten minutes after the 23 Dec deploy, a recent visitor's cached files can mix with new ones (angry brow applied twice, or the still image only). It clears by itself.
- Browser Back to `#p-ohrin` can land about 100px low.
- Very wide screens (1920+) have side gutters from the old `.wrap` max-width.
- The 1.17 MB model could be decimated further for phones.
