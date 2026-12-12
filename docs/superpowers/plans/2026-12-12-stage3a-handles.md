# Stage 3a Handles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let visitors drag the skull's jaw, four fangs and head turn, with a technical-drawing overlay of live readouts; the pose stays until reset.

**Architecture:** Pure maths in `assets/js/handle-math.js` (no DOM, no three, tested with `node --test`). `skull.js` adds anchor projection and fang length/scale. New `assets/js/handles.js` builds the overlay and handles input; `hero.js` lazy-imports it once the skull is live, gives it a pose controller (held yaw) and calls its `update()` after each draw.

**Tech Stack:** plain ES modules, three 0.187.0 (already vendored), SVG + HTML overlay, Node 22 `node:test`, playwright-cli checks on the laptop.

**Spec:** `docs/superpowers/specs/2026-12-12-stage3a-handles-design.md` (with `2026-12-12-stage3-handles-and-expressions.md` and `2026-12-11-skull-hero-and-rail-design.md`).

## Global Constraints

- Work on a branch off `playground`; never push `main` (it deploys). Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Default look unchanged before anyone touches a handle (jaw rest 0.24 rad, fang scale 1, follow + sway).
- Palette: white ink, `--accent #ff3d5a` for active, square corners, `var(--sans)`. Copy lowercase, no em-dashes.
- Nothing new loads before the page is usable: `handles.js` is imported only after `data-skull="live"`.
- `prefers-reduced-motion`: handles work, values apply at once, one frame per change.
- 44 px hit areas; vertical swipes off the handles still scroll the page (`pan-y` stays on the stage).
- Values: jaw 0.10..0.75 rad (step 2 deg); fang scale 0.5..1.8 (step 1 mm); head yaw -1.3..0.7 rad (step 5 deg, 0.006 rad per px); readouts jaw = deg past rest, fang = tip-to-gumline mm, head = deg from yaw 0.

## Review Focus

1. A phone swipe that starts on the stage but off a handle must still scroll (check `touchScroll`).
2. Resizing or rotating while posed: handles follow the skull (check `resizePosed`).
3. WebGL context loss while posed: overlay removed, still image back, no errors (check `ctxlossPosed`).
4. Tabbing to a handle while the overlay is hidden shows it (check `focusShows`).
5. Reduced motion: a keyboard step redraws once and holds (check `reducedStep`).

---

### Task 1: Handle maths

**Files:** Create `assets/js/handle-math.js`; Test `tools/check/handle-math.test.mjs`

**Interfaces:** Produces
`JAW {rest, min, max, stepDeg}`, `FANG {min, max, stepMm}`, `HEAD {base, range, min, max, perPx, stepDeg}`,
`clamp(v, lo, hi)`, `jawReadout(rx) -> string`, `fangReadout(mm) -> string`, `headReadout(yaw) -> string`,
`jawFromDrag(startRx, dyPx, armPx) -> rad`, `fangScaleFromDrag(startScale, gum{x,y}, tip{x,y}, p{x,y}) -> scale`,
`headFromDrag(startYaw, dxPx) -> rad`, `stepJaw(rx, dir)`, `stepFang(scale, baseMm, dir)`, `stepHead(yaw, dir)`,
`isPosed({jaw, scales: number[], heldYaw}) -> bool`.

- [ ] Step 1: tests: `jawReadout(0.24) === 'jaw 0°'`; `jawReadout(0.24 + 10 * Math.PI / 180) === 'jaw 10°'`; `fangReadout(21.94) === '21.9 mm'`; `headReadout(0) === 'head straight'`; `headReadout(0.3)` is `'head 17° right'`, `headReadout(-0.3)` is `'head 17° left'`; `jawFromDrag(0.24, 50, 100) ≈ 0.74`, clamps at 0.75 and 0.10, arm below 20 px treated as 20; `fangScaleFromDrag(1, {0,0}, {0,10}, {0,15}) ≈ 1.5`, `{0,40}` clamps 1.8, pointer behind the gum clamps 0.5, tip within 4 px of gum returns the start scale; `headFromDrag(-0.3, 100) ≈ 0.3`, clamps -1.3 and 0.7; `stepJaw(0.24, 1) ≈ 0.24 + 2°`; `stepFang(1, 20, 1) ≈ 1.05`; `stepHead(0, -1) ≈ -5°`; `isPosed` false at defaults, true for jaw off rest, any scale ≠ 1, or a held yaw.
- [ ] Step 2: `node --test tools/check/*.test.mjs` fails (module missing).
- [ ] Step 3: implement; readouts round to whole degrees and one decimal mm, `-0` prints as `0`.
- [ ] Step 4: `node --test tools/check/*.test.mjs` passes.
- [ ] Step 5: commit.

### Task 2: Skull anchors and fang length

**Files:** Modify `assets/js/skull.js`

**Interfaces:** Produces on the SkullApi:
`anchors() -> {centre, crown, chin, hinge, fangs: {upperL|upperR|lowerL|lowerR: {gum, tip}}}` (CSS px in the view, `{x, y}`; missing fangs omitted),
`fangLength(key) -> mm` (tip-to-gumline, times current scale), `fangScale(key)`, `setFangScale(key, s)`, `jawRest` (number).

- [ ] Step 1: add `anchors` etc. to the expected-API list in `tools/check/handles-checks.js` (written in Task 3; run on the laptop).
- [ ] Step 2: at load, find local anchor points: chin = Mandible vertex with |x| < 5 mm and lowest y; crown = Skull vertex with highest y; hinge = Mandible origin; each fang tip = vertex with extreme local y (min for uppers, max for lowers), gum = fang origin. `anchors()` calls the existing `frame(cssW, cssH)`, updates world matrices and projects through the camera.
- [ ] Step 3: `node --check assets/js/skull.js`; commit.

### Task 3: Overlay, handles and hero integration

**Files:** Create `assets/js/handles.js`, `tools/check/handles-checks.js`; Modify `assets/js/hero.js`, `index.html` (CSS only)

**Interfaces:** Consumes Task 1 and Task 2. Produces
`mountHandles({stage, view, api, pose}) -> {update(), destroy()}`, where `pose = {hold(yaw), release(), yaw(), held(), redraw(), reduced()}` comes from `hero.js`.

- [ ] Step 1: write `tools/check/handles-checks.js` (playwright-cli `async page => {}` style, like `hero-checks.js`): `api` (anchors etc. exist), `hiddenAtRest`, `hoverShows`, `focusShows`, `jawDrag` (rotation and readout change, stays after release), `fangDrag`, `headHold` (cursor moves no longer turn the head), `reset` (defaults back, follow resumes, reset hidden), `keys`, `touchScroll`, `resizePosed`, `reducedStep`, `ctxlossPosed`, `overflow390`, `console`.
- [ ] Step 2: (laptop) run it: fails, no overlay yet.
- [ ] Step 3: `hero.js`: held yaw pins `tYaw` and `tPitch = REST_PITCH`, skips sway, follow and touch turning; draw() ends with `handles?.update()`; lazy-import `handles.js` after live; destroy on fallback.
- [ ] Step 4: `handles.js`: overlay is a sibling of `.skull-view` (`role="group"`, label "pose the skull"), SVG lines + `role="slider"` handles with `aria-valuetext`, callouts, reset button; pointer capture drags; arrow keys and Home; `data-posed` and reset `hidden` from `isPosed`.
- [ ] Step 5: `index.html` CSS: view and overlay share grid cell 1/1, credit row 2; overlay hidden until stage hover, focus-within or posed; always faint on `(hover: none)`; handles `touch-action: none`.
- [ ] Step 6: `node --test tools/check/*.test.mjs` and `node --check` on every module; (laptop) run `handles-checks.js`, `hero-checks.js`, `rail-regressions.js`.
- [ ] Step 7: commit.

### Task 4: Review and handoff

- [ ] Fresh reviewer (Opus subagent) on the branch diff; fix what it finds.
- [ ] Update `docs/HANDOFF.md` (3a built, what is unverified in a browser, how to check).
- [ ] Commit and push the working branch (not `main`).
