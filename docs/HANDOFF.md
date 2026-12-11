# Handoff: playground portfolio

Last updated 12 Dec 2026. Branch `playground`, **not pushed** (pushing `main` deploys the live site; push only when Adam says so).

## Where things stand

- Stage 1 (braille skull hero) and stage 2 (pinned project rail): built, reviewed by a fresh Opus subagent, fixes committed.
- Adam tried it locally: "everything feels smooth".
- Stages 3 to 7: not started.
- Not yet tested on a real phone.

Preview: `python3 -m http.server 4000 --bind 127.0.0.1 --directory ~/Documents/adamafzainizam.github.io`, then http://127.0.0.1:4000/

## Open bug: fangs look janky (do this first)

Adam, 12 Dec: "the skull's fangs are kinda janky. the bottom fangs look like they're just glued onto the existing ones but the top fangs look somewhat better."

Leads (not yet verified):
- The teeth are one fused shell, so each fang is a new mesh laid over it (`tools/blender/site_skull.py`). The original canine bump underneath was never removed (flattening it left shards).
- Lower fangs sit 13° round the arch from straight ahead, but the measured lower canine is at 18°. Uppers are at 28° against a canine at 27°. That mismatch probably explains why only the lowers look stuck on.
- Things to try: move the lowers onto the real canine position; cut away the tooth under each fang and blend the root into the gum.

Rebuild: `blender -b ~/Documents/skull-work/site-skull.blend --python tools/blender/site_skull.py -- --stage final --out assets/models/skull.glb --renders <dir>` (headless; leave Adam's open Blender alone; never write into `~/Documents/james-chin-portfolio`).
Then: `node tools/check/glb-contract.mjs assets/models/skull.glb --final` (GLB limit 1.2 MB, about 31 KB spare), judge it in the braille render on the page, and regenerate `assets/site/skull-still.png` (reduced motion on, `api.toImage({width:960,height:1200})`, quantize to 64 colours with PIL).
Keep the four objects `Fang_UL/UR/LL/LR` with origins at the gumline (stage 3 drags them).

## Remaining stages

Each gets a short design chat and Adam's OK before building.

3. **Drag handles and measurement overlay.** Handles on jaw and fangs with live readouts; overlay like a technical drawing (dashed lines, ticks, callouts). Hooks: `api.jaw` (rotation.x, rest 0.24, positive opens), `api.fangs.{upperL,upperR,lowerL,lowerR}`. Skills: threejs-interaction, apple-design (drag and spring feel), img2threejs only if modelling from a reference image.
4. **Beat pad.** Small step sequencer that pulses the skull and dots. Silent until the visitor presses play. Plain Web Audio, no skill. Hook: `api.pulse(0..1)`.
5. **Save as PNG.** Export whatever the visitor made of the skull. Hook: `api.toImage({width, height, chrome})`.
6. **Chrome shards.** Orbit the skull, one per project; clicking jumps to it. Hook: `jumpTo(index | id)` from `assets/js/rail.js`. Skills: threejs-interaction, apple-design.
7. **Blueprint mode.** A toggle that redraws the whole site as a technical drawing.

Extra visuals, any stage: algorithmic-art.

`skullReady` (from `assets/js/hero.js`) resolves to the skull API, or null if only the still is shown.

## How Adam wants this run

- Main session on Sonnet talks to him and does routine building. Spawn subagents with model "opus" for design/plan, shader and hard 3D or maths, a fresh reviewer per stage, and any bug failed twice. Never two agents editing `index.html`. Check their work before calling it done.
- Taste, copy rules and project rules: see `docs/superpowers/specs/2026-12-11-skull-hero-and-rail-design.md`.
- Preview locally and check screenshots; his Chrome can't be resized (390px iframe or playwright-cli).

## Code map

- `assets/js/hero.js` input, motion, lazy load, fallback. `skull.js` + `skull-shaders.js` rendering (`SKULL_TUNING`). `rail.js` rail.
- Plan for stages 1-2: `docs/superpowers/plans/2026-12-11-skull-hero-and-rail.md`. Deviations from it: jaw rest 0.24, yaw -0.3, longer fangs, three.js left unminified.

## Checks

`playwright-cli run-code "$(cat tools/check/<file>.js)"` with the server running, in a fresh browser session each time.
- `hero-checks.js`: the "live" and "touchTurn" results can read false only because software WebGL is slow.
- `rail-checks.js`: `short: false` is expected (1280x640 is pinned on purpose); one ERR_FAILED is the deliberately blocked model.
- `rail-regressions.js`: slow wheel, click during snap, resize keeps place, fit at laptop sizes.
- `tools/check/skull.html`: `window.runChecks()` for the renderer.

## Known minor issues

- Browser Back to `#p-ohrin` can land about 100px low.
- Very wide screens (1920+) have side gutters from the old `.wrap` max-width.
- The 1.17 MB model could be decimated further for phones.

## Fang fix interrupted (12 Dec)

An Opus agent started on the fangs and was stopped because of the usage limit. Any uncommitted changes in the working tree are its unfinished, unchecked work: review `git diff` or discard before building on it. The last commit is the good version. After the fix, Adam wants to see whether the site is ready to publish. Note: the repo is public, so docs/ would be visible on GitHub (not on the site).
