# Handoff: playground portfolio

Last updated 12 Dec 2026. Branch `playground`, **not pushed** (pushing `main` deploys the live site; push only when Adam says so).

## Where things stand

- Stage 1 (braille skull hero) and stage 2 (pinned project rail): built, reviewed by a fresh Opus subagent, fixes committed.
- Adam tried it locally: "everything feels smooth".
- Stages 3 to 7: not started.
- Not yet tested on a real phone.

Preview: `python3 -m http.server 4000 --bind 127.0.0.1 --directory ~/Documents/adamafzainizam.github.io`, then http://127.0.0.1:4000/

## Fangs: fixed (12 Dec)

Lowers moved onto the measured canine (18 deg), old canines carved into the fangs, roots flared into the bone (`carve()`, `eminence()` in `site_skull.py`). GLB contract passes (1.17 MB), skull-still.png regenerated. Adam has not yet looked at it live. Keep the four `Fang_*` objects with origins at the gumline (stage 3 drags them).

Also fixed: a rail race where a strip click soon after a wheel notch could be dragged back by a leftover snap timer (`jumping` guard in `rail.js`).

## Next up

Site is live on `main` (pushed 12 Dec, lede now "i build stuff"). Stage 3 is specced and agreed: `docs/superpowers/specs/2026-12-12-stage3-handles-and-expressions.md` (3a handles + overlay, then 3b expressions; default stays angry with fangs). No stage 3 code yet. Work on `playground`; merging to `main` deploys.

## Continuing from a phone (checked 12 Dec, not yet tried)

- Official docs: in the Claude app's **Code** tab pick `adamafzainizam/adamafzainizam.github.io`, branch `playground`, and say "read docs/HANDOFF.md and continue". Connect GitHub at claude.ai/code first if asked. Claude Duet's help page says it can start Claude Code sessions but does not mention GitHub.
- A cloud session does not have the laptop's skills, Blender or open browser. Stage 3a (handles + overlay) needs no model rebuild; 3b does (Blender), so leave it for the laptop.
- Do not copy skills into this repo: it is public.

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
