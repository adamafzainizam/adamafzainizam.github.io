# Skull Hero and Project Rail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the single-page portfolio a braille-dot 3D vampire skull hero (stage 1) and a pinned horizontal project rail (stage 2), while the work stays easy to find without touching either.

**Architecture:** `index.html` stays the page and keeps working with no JavaScript. Hand-written ES modules under `assets/js/` add the playful layers on top: `skull.js` (three.js scene plus a braille/chrome compositing shader), `hero.js` (lazy loading, motion, input, fallback) and `rail.js` (GSAP ScrollTrigger rail, phone swipe, `jumpTo`). Libraries are copied into `assets/vendor/` and resolved with an import map; the model is built in Blender from a copy of the source skull and exported to `assets/models/skull.glb`. No build step.

**Tech Stack:** three 0.187.0 (ES modules, GLTFLoader + meshopt), GSAP 3.15.1 + ScrollTrigger (UMD), Blender 5.2 via the Blender MCP, Node 24 for the GLB contract check, playwright-cli for every browser check, `python3 -m http.server` for local preview.

**Spec:** `/home/adom/Documents/adamafzainizam.github.io/docs/superpowers/specs/2026-12-11-skull-hero-and-rail-design.md` (read it with this plan).

## Global Constraints

- Branch `playground`. Commit after each task. **Never push** (pushing `main` deploys; don't push `playground` either). End every commit message with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `/home/adom/Documents/james-chin-portfolio` is read only: copy from it, never write into it. Never save `tools/blender/head.blend`; work on a copy at `/home/adom/Documents/skull-work/site-skull.blend` (outside both repos, not committed).
- Only one agent edits `index.html` at a time. Owners below: T1, T5, T6 (all "main", in that order). T2 to T4 never touch it.
- Type: `var(--sans)` only (Helvetica stack already in `:root`). Palette: existing `:root` tokens (`--bg #06080d`, `--denim`, `--ink`, `--ink-2`, chrome gradients, one accent `--accent #ff3d5a`). Square corners everywhere.
- Layout: fill the width (content edges sit on the `.wrap` gutters, no centred column, no empty side margins). Ornaments (sigils, credit) get their own grid cells and overlap nothing. Spacing is checked by measuring `getBoundingClientRect()`, not by eye.
- Sigils: only `assets/site/sig-*.png` via the existing `.sig` classes. No generated or symmetrical ornaments.
- Copy: lowercase, first person, casual, no em-dashes (no `—` anywhere in new text). Allowed hobby facts: mma (bjj, kickboxing), used to produce music, technical drawing at SMK, wants a degree and career in ai. Invent nothing else. No phone number anywhere.
- Model credit, verbatim (only change: link markup): `Skull and mandible adapted from "Visible Human Male Skull" (NIH 3D, 3DPX-012260), from the NLM Visible Human Project, licensed CC BY. Modified.` linking `https://3d.nih.gov/entries/3DPX-012260`.
- All site URLs are root-absolute (`/assets/...`), like the existing ones.
- The page must be usable (content, nav, links) before any three.js file or the GLB is requested. `prefers-reduced-motion: reduce` is honoured everywhere. Works at 390 px wide.
- Coordinate contract for the model (three.js, Y up): face points **+Z**, subject's left is **+X**. `Mandible.rotation.x > 0` opens the jaw. Jaw rest pose on the site: `Mandible.rotation.x = 0.14` (8°).
- Head pose numbers (radians): base yaw `-0.45` (face turned toward the copy column, i.e. screen left), reduced-motion pose yaw `-0.55`, pitch `-0.06`. Yaw > 0 turns the face to screen right; pitch > 0 tilts the face down.
- Where the design skills (impeccable, design-taste-frontend) disagree with these constraints, the constraints win.

**Local preview (every task that checks the page):**
`python3 -m http.server 4000 --bind 127.0.0.1 --directory /home/adom/Documents/adamafzainizam.github.io` (run in background), then `playwright-cli open http://127.0.0.1:4000/`. Desktop checks at `playwright-cli resize 1440 900`, phone at `playwright-cli resize 390 844` (the user's Chrome can't resize; if checking there, use a 390 px iframe). Screenshots go to the scratchpad, not the repo.

## Review Focus

1. **Short laptop screens** (1366×768, or 1280×720 at 125% zoom): pinned rail panels must not clip their text or links. Expect the pin to switch off below a minimum height. Pinned by a test in T6 (Step 1, `fits` and `short` checks).
2. **Resizing or rotating after load** (desktop to phone width and back): the rail must change mode cleanly (no stray pin spacer or transform) and the skull canvas must keep its aspect. Pinned in T6 Step 1 (`resize` check) and T5 Step 1 (`resize` check).
3. **Deep links** (`/#writing`, `/#contact`, back/forward): the pin spacer adds height after load; a deep link must still land on its section. Pinned in T6 Step 1 (`deeplink` check).
4. **WebGL context loss or a slow or failed model download on a phone**: the braille still must stay or come back, with no console errors. Pinned in T5 Step 1 (`nowebgl`, `noglb`, `ctxloss` checks).
5. **Touch on the skull**: a vertical swipe that starts on the stage must scroll the page; only a mostly horizontal drag turns the skull. Pinned in T5 Step 1 (`touch` check).

---

## Execution order and owners

| Task | Owner | Skills to load | Needs | Touches index.html |
|---|---|---|---|---|
| T1 Vendor libs and hero layout | main | impeccable, design-taste-frontend, playwright-cli, superpowers:verification-before-completion | none | yes |
| T2 Base model: clean, split canines, rig jaw, export | main (Blender MCP) | superpowers:verification-before-completion | none | no |
| T3 Brow furrow and vampire fangs | opus (Blender MCP) | superpowers:verification-before-completion | T2 | no |
| T4 Skull renderer: braille/chrome shader and API | opus | threejs-shaders, threejs-materials, threejs-lighting, threejs-postprocessing, playwright-cli, superpowers:verification-before-completion | T1 (vendor files); develops against T2's GLB | no |
| T5 Hero behaviour, lazy load, still, fallback | main | playwright-cli, web-accessibility, performance-and-web-vitals, superpowers:verification-before-completion | T1, T3, T4 | yes |
| Checkpoint A: stage 1 review | fresh opus reviewer | superpowers:verification-before-completion, playwright-cli, web-accessibility | T5 | no |
| T6 Project rail | main | gsap-scrolltrigger, impeccable, web-accessibility, playwright-cli, superpowers:verification-before-completion | Checkpoint A passed | yes |
| Checkpoint B: stage 2 review | fresh opus reviewer | same as A, plus gsap-scrolltrigger | T6 | no |

Suggested timeline: main runs T2 first (it unblocks T3), then T1. Opus runs T4 as soon as T1's vendor step is committed, using T2's GLB once it exists, and T3 in parallel once T2 is done (only T3 uses Blender). Main then runs T5.

## File map

| Path | Owner | Responsibility |
|---|---|---|
| `index.html` | T1, T5, T6 | Markup, CSS, import map, script tags. Existing inline script keeps reveal, braille field, clock. |
| `assets/vendor/three/**` | T1 | three 0.187.0 module build plus the addons used, with `LICENSE`. |
| `assets/vendor/gsap/gsap.min.js`, `ScrollTrigger.min.js` | T1 | GSAP 3.15.1 UMD builds. |
| `tools/blender/site_skull.py` | T2, T3 | Blender functions for the model pipeline (run through the Blender MCP). |
| `tools/blender/model-baseline.json` | T2, T3 | Measurements the contract check compares against. |
| `tools/check/glb-contract.mjs` | T2 (T3 extends) | Node check of `skull.glb`: names, hierarchy, origins, sizes, jaw pivot, fang shape, brow. |
| `assets/models/skull.glb` | T2, T3 | The model. |
| `assets/js/skull-shaders.js` | T4 | GLSL strings for the braille and composite passes. |
| `assets/js/skull.js` | T4 | Scene, materials, render targets, the `SkullApi`. No DOM events, no timers. |
| `tools/check/skull.html` | T4 | Bare harness page that mounts the skull for checks and tuning. |
| `assets/js/hero.js` | T5 | Lazy load, RAF loop, springs, pointer/touch, pause, reduced motion, fallback, `skullReady`. |
| `assets/site/skull-still.png` | T5 | 960×1200 braille still shown first and as fallback. |
| `assets/js/rail.js` | T6 | Rail modes, pin, strip, `jumpTo`, focus handling. |

`_config.yml` already has `exclude: [docs, tools]`; nothing to change there.

---

## Stage 1: skull hero

### Task 1: Vendor libraries and hero layout (owner: main)

**Files:**
- Create: `assets/vendor/three/three.module.js`, `three.core.js`, `LICENSE`, `addons/loaders/GLTFLoader.js`, `addons/utils/BufferGeometryUtils.js`, `addons/utils/SkeletonUtils.js`, `addons/libs/meshopt_decoder.module.js`, `addons/environments/RoomEnvironment.js`
- Create: `assets/vendor/gsap/gsap.min.js`, `assets/vendor/gsap/ScrollTrigger.min.js`
- Modify: `index.html` (head: import map; CSS lines 133-171 hero block, 129, 242; markup lines 281-307; script lines 552-580)

**Interfaces:**
- Produces: import map `{"imports": {"three": "/assets/vendor/three/three.module.js", "three/addons/": "/assets/vendor/three/addons/"}}` in `<head>` before any module script. DOM: `#skull-stage` (grid cell) containing `.skull-view[role=img]` containing `img.skull-still`; `.skull-credit` inside `#skull-stage`. T5 inserts its canvas into `.skull-view`.

- [ ] **Step 1: Write the failing checks.** With the server running and `playwright-cli open http://127.0.0.1:4000/`, `resize 1440 900`, run:

```js
// playwright-cli eval "async () => { ... }"  (returns an object; every value must be true)
async () => {
  const m = await import('/assets/vendor/three/addons/loaders/GLTFLoader.js');
  const s = document.querySelector('#skull-stage'), v = s?.querySelector('.skull-view[role=img]');
  const copy = document.querySelector('.hero-copy'), sig = document.querySelector('.sig-hero');
  const wrap = document.querySelector('.hero .wrap'), cs = getComputedStyle(wrap);
  const r = el => el.getBoundingClientRect(), hit = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
  const h1 = document.querySelector('h1.name');
  return {
    gltf: typeof m.GLTFLoader === 'function',
    noPixelFig: !document.querySelector('[data-pixel]'),
    stage: !!v && !!s.querySelector('img.skull-still') && /3DPX-012260/.test(s.querySelector('.skull-credit a')?.href),
    stageRightEdge: Math.abs(r(s).right - (r(wrap).right - parseFloat(cs.paddingRight))) <= 1,
    stageRightOfCopy: r(s).left >= r(copy).right,
    noOverlap: !hit(r(sig), r(s)) && !hit(r(sig), r(copy)),
    nameFits: h1.scrollWidth <= h1.clientWidth + 1,
    noHScroll: document.documentElement.scrollWidth <= innerWidth,
    noThreeYet: !performance.getEntriesByType('resource').some(e => /three\.core|skull\.glb/.test(e.name)),
  };
}
```

At `resize 390 844` re-run and additionally require DOM-visual order: `r(copy).bottom <= r(s).top && r(s).bottom <= r(sig).top`, and `stageRightOfCopy` is not required.

- [ ] **Step 2: Run to verify it fails.** Expected: import rejects (404) and `stage`, `noPixelFig` false.

- [ ] **Step 3: Vendor the libraries.** Copy from `/home/adom/Documents/james-chin-portfolio/node_modules/three/` (`build/three.module.js`, `build/three.core.js`, `LICENSE`, and the `examples/jsm/` files listed above into the matching `addons/` subfolders, keeping relative imports intact) and from `node_modules/gsap/dist/` (`gsap.min.js`, `ScrollTrigger.min.js`). Then try to shrink the two big three files in place: `npx --yes esbuild@0.25 <file> --minify --format=esm --outfile=<file>.min.js` and replace the original only if the command succeeds and the import check still passes. If npx is offline, keep the unminified copies (they are lazy-loaded and gzipped by Pages). Run `grep -rhn "from '" assets/vendor/three/addons` and confirm every relative import has its file. Commit the vendor files now (`git add assets/vendor && git commit -m "Vendor three 0.187.0 and gsap 3.15.1"`) so T4 can start.

- [ ] **Step 4: Rebuild the hero.** Remove the draftdrill `<figure data-pixel>`, its pixel-resolve script (lines 552-580), the `.win-body canvas.px` rule and the `.hero figure` animation selector. New markup inside `.hero .wrap`: `.hero-grid` with three children in this DOM order: `.hero-copy` (status line, `h1.name`, lede, actions, all existing copy unchanged), `#skull-stage.skull-stage`, `.sig.sig-s3bh.sig-hero`. `.skull-view` gets `role="img"` and `aria-label="a skull drawn in braille dots, with vampire fangs and an angry brow"`; `img.skull-still` has `src="/assets/site/skull-still.png" width="960" height="1200" alt="" decoding="async"` (the file arrives in T5; until then a missing image is expected). Credit `<p class="skull-credit tag">` with the exact credit text, the parenthesised "NIH 3D, 3DPX-012260" as the link.
  CSS: desktop (`min-width: 56.01rem`) `.hero-grid { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); grid-template-areas: "copy stage" "sig stage"; }`; stage `height: clamp(32rem, calc(100svh - 7rem), 60rem)`, `.skull-view` fills it above the credit; credit sits in the stage's bottom-right corner in its own row, not over the image. Phone: one column, areas copy / stage / sig, `.skull-view { aspect-ratio: 4 / 5 }`. Still: `object-fit: contain`. Size `h1.name` so "afzainizam" fits its column at 1280, 1440, 1920 and 390 (the check, not your eye, decides). Stage gets `touch-action: pan-y` (T5 relies on it). Keep the rise-in animation for copy, add the stage to it with `--i:5`.

- [ ] **Step 5: Add the import map** as `<script type="importmap">` right after the inline `js` class script in `<head>`.

- [ ] **Step 6: Run the checks.** Both widths: every value `true`. `playwright-cli console error` shows nothing except the expected 404 for `skull-still.png`. Screenshot both widths to the scratchpad and look: nothing overlaps, sigil sits in its own cell under the copy.

- [ ] **Step 7: Commit** `git add index.html && git commit -m "Hero: two-column skull stage layout, vendor three and gsap"`.

### Task 2: Base model (owner: main, Blender MCP)

**Files:**
- Create: `tools/check/glb-contract.mjs`, `tools/blender/site_skull.py`, `tools/blender/model-baseline.json`, `assets/models/skull.glb`
- Work copy (not committed): `/home/adom/Documents/skull-work/site-skull.blend`

**Interfaces:**
- Produces `assets/models/skull.glb`, meshopt-compressed, no morph targets, no `Skin`, hierarchy:
  ```
  Head (empty, at origin)
  ├─ Skull            ├─ Teeth_Upper   ├─ Fang_UL   ├─ Fang_UR
  └─ Mandible (origin = midpoint of the two condyle heads)
       ├─ Teeth_Lower  ├─ Fang_LL  └─ Fang_LR
  ```
  `L`/`R` are the subject's left/right (+X is left). Each `Fang_*` origin sits at its gumline (centroid of the crown's open boundary loop); objects carry no rotation or scale (identity, applied).
- Produces `tools/blender/model-baseline.json`: `{ "canineLenUpper": mm, "canineLenLower": mm, "brow": null }` (canine length = fang bbox extent along Y in metres×1000).
- Produces `node tools/check/glb-contract.mjs <glb> [--final]`, exit code 0 on pass, prints one line per assertion.

- [ ] **Step 1: Write the contract check.** `glb-contract.mjs` imports `GLTFLoader` and `MeshoptDecoder` by absolute path from `/home/adom/Documents/james-chin-portfolio/node_modules/three/examples/jsm/` (set `globalThis.self ??= globalThis` first if the loader needs it), parses the file with `loader.parseAsync(buffer.buffer, '')`, and asserts:
  - file size ≤ 1.2 MB; total triangles ≤ 95 000
  - exact node names and parenting as above; no object named `Skin`; no mesh has `morphAttributes.position`
  - every node has identity rotation and unit scale
  - upper fangs: local geometry `bbox.max.y ≤ 0.001` and `bbox.min.y < -0.004`; lower fangs: `bbox.min.y ≥ -0.001` and `bbox.max.y > 0.004` (origin at the gumline, crown pointing away from it)
  - jaw pivot: after `Mandible.rotation.x = 0.14` and `updateMatrixWorld`, the lowest world-space Mandible vertex moves down by ≥ 5 mm, and the Mandible vertices nearest the origin (within 12 mm) move ≤ 1.5 mm
  - `--final` (T3 adds these, see T3): fang ratios, tip shape, brow values
- [ ] **Step 2: Run it against the source** `node tools/check/glb-contract.mjs /home/adom/Documents/james-chin-portfolio/public/models/head.glb`. Expected: FAIL (Skin present, no fangs, no Head).
- [ ] **Step 3: Prepare the work file.** Through the Blender MCP: `get_scene_info`; if `bpy.data.is_dirty` and the open file is not ours, stop and ask before opening anything. Copy `head.blend` to the work path with `shutil.copy2`, `bpy.ops.wm.open_mainfile` the copy, and assert `bpy.data.filepath` equals the work path before any save. Write `site_skull.py` with these functions and run them in order (exec the file's text in the MCP, then call):
  - `prepare()`: set all shape key values to 0 and `shape_key_clear()` on every mesh; delete `Skin` and every object that is not `Skull`, `Mandible`, `Teeth_Upper`, `Teeth_Lower`; apply transforms.
  - `split_canines()`: separate loose parts of each teeth mesh, pick the canine crown per side (third crown from the midline along the arch; confirm with `look` from below), rejoin the rest, name the canines `Fang_UL/UR/LL/LR`, origin at the boundary-loop centroid (fallback if the crown is closed: centroid of vertices within 1.5 mm of its gum end). Record `canineLenUpper/Lower` (mean of the pair) in `model-baseline.json`.
  - `rig()`: Mandible origin at the condyle midpoint (each condyle: centroid of Mandible vertices within the top 8 mm on that side of x = 0); parent Teeth_Lower and lower fangs to Mandible, upper fangs, Teeth_Upper, Skull, Mandible to a new empty `Head` at the origin, all with keep-transform.
  - `export(path)`: export selected hierarchy as GLB with `export_yup=True`, `export_morph=False`, vertex colours kept (baked AO in COLOR_0), no cameras/lights/images, and `export_meshopt_compression_enable=True` if that property exists (read the property list like the source `export.py` does). If it does not exist, export plain then run `npx --yes @gltf-transform/cli meshopt <in> <out>`. If over budget, decimate `Skull` (Decimate collapse) until the check's size passes; the braille render hides the difference.
  - Save only the work copy (`bpy.ops.wm.save_mainfile()` after asserting the path).
- [ ] **Step 4: Run the check** on `assets/models/skull.glb` (without `--final`). Expected: PASS on every line. `look` at front and three-quarter with the jaw at 0.14 rad and confirm the canines read as separate objects in the right places.
- [ ] **Step 5: Commit** `git add tools/check/glb-contract.mjs tools/blender/site_skull.py tools/blender/model-baseline.json assets/models/skull.glb && git commit -m "Model: skull without skin or keys, split canines, jaw pivot at condyles"`.

### Task 3: Brow furrow and vampire fangs (owner: opus, Blender MCP)

**Files:**
- Modify: `tools/blender/site_skull.py` (add `furrow_brow()`, `make_fangs()`), `tools/blender/model-baseline.json` (fill `brow`), `tools/check/glb-contract.mjs` (add `--final` assertions), `assets/models/skull.glb`

**Interfaces:**
- Consumes: T2's work file, hierarchy, names and origins (unchanged by this task), `model-baseline.json`.
- Produces: same contract as T2 plus the `--final` assertions below. `brow` in the baseline: `{ "before": {...}, "after": {...} }` with inner (x = ±12 mm) and lateral (x = ±35 mm) supraorbital-margin points, each `{y, z}` in mm (three.js axes), measured by the same function before and after, converted to three.js axes (y = Blender Z, z = -Blender Y).

- [ ] **Step 1: Add the `--final` assertions** to `glb-contract.mjs`:
  - upper fang length (local bbox Y extent) between 1.8× and 2.2× `canineLenUpper`; lower fang length between 0.5× and 0.7× the upper fang length
  - tip sharpness: XZ width of the vertices in the last 10 % of length ≤ 15 % of the XZ width in the first 10 %
  - curve: the tip vertex (farthest from origin) is 1 to 3 mm behind (−Z) the root centroid, for all four
  - brow (from the baseline): inner points lowered (y) by ≥ 5 mm and moved forward (z) by ≥ 3 mm; lateral points moved ≤ 1 mm; left and right inner drops within 1 mm of each other
- [ ] **Step 2: Run** `node tools/check/glb-contract.mjs assets/models/skull.glb --final`. Expected: FAIL on fang lengths and brow (brow is `null`).
- [ ] **Step 3: Implement `furrow_brow()`** in `site_skull.py`: measure the brow points into `before`; displace `Skull` vertices in the supraorbital band so the inner ends go down and forward into an angry V (targets: inner −6 mm Y, +4 mm forward; zero at the lateral ends), with a smooth falloff (no creases), symmetric about x = 0; measure `after`. Deliberately not anatomical. Non-manifold edge count of `Skull` must be the same before and after.
- [ ] **Step 4: Implement `make_fangs()`**: reshape each `Fang_*` in place (origin and name unchanged): stretch away from the gumline (upper to about 2×, lower so it is about 0.6× the new upper), taper to a sharp point, bend the tip back about 12°, and tilt upper fangs slightly forward if needed so they clear the lower teeth at the rest pose. Classic vampire double set, slightly curved. Then, in Blender, with Mandible rotated to the rest pose (0.14 rad about local X, the opening direction), build `mathutils.bvhtree.BVHTree.FromObject` trees and assert `overlap()` is empty for every upper fang against Mandible and Teeth_Lower, and every lower fang against Skull and Teeth_Upper; reset the rotation to 0 before export.
- [ ] **Step 5: Export and run the check** with `--final`. Expected: PASS on every line. `look` front, three-quarter and profile at jaw 0.14 rad; the brow reads as an angry V and four fangs show.
- [ ] **Step 6: Commit** `git add tools assets/models/skull.glb && git commit -m "Model: angry brow furrow and double vampire fangs"`.

### Task 4: Skull renderer, braille/chrome shader and API (owner: opus)

**Files:**
- Create: `assets/js/skull.js`, `assets/js/skull-shaders.js`, `tools/check/skull.html`

**Interfaces:**
- Consumes: import map from T1 (`import * as THREE from 'three'`, `three/addons/...`); model contract from T2/T3. Until T3 lands, develop against T2's GLB.
- Produces (`assets/js/skull.js`):
  ```js
  export async function mountSkull(canvas, { modelUrl = '/assets/models/skull.glb', onContextLost } = {}) // -> Promise<SkullApi>; rejects if WebGL or the model fails
  // SkullApi:
  {
    renderer, head, jaw, fangs: { upperL, upperR, lowerL, lowerR },   // three objects; jaw = Mandible at rotation.x 0.14
    setRotation(yaw, pitch),            // radians, applied to the head group pivoting at the skull's bbox centre
    setLens(x, y, strength),            // CSS px from the canvas top-left; strength 0..1 (0 = no chrome pass)
    pulse(amount),                      // 0..1, decays with a 120 ms half-life; enlarges and brightens dots (stage 4)
    resize(width, height),              // CSS px; pixel ratio min(devicePixelRatio, 2)
    render(),                           // draws one frame; time-based decay uses performance.now()
    toImage({ width, height, chrome = false } = {}) // -> Promise<Blob> (image/png, transparent background; lens forced off unless chrome, which keeps the current lens)
    dispose(),
  }
  ```
  `skull.js` owns no DOM listeners other than `webglcontextlost` on its canvas (calls `onContextLost()`), and no RAF loop.

Rendering pins (from the spec): the scene renders offscreen; a full-screen pass turns it into braille cells of 2×4 dots, each dot's radius and brightness following the lit luminance at that dot (dark = no dot, background transparent so the page's braille field shows through). Cell size 8×14 CSS px (tunable within 6×11 to 10×18); the gap between cells is visibly larger than the dot pitch inside a cell, so it reads as braille. Dot colour ramps from the field's `rgb(157 182 230)` to near white; no red in the braille layer. Inside a soft circle (radius 120 CSS px, 90 when the canvas is under 600 px wide; 36 px soft edge, scaled by `strength`) the composite shows a polished chrome render (metalness 1, low roughness) whose reflections contain the accent `#ff3d5a` (e.g. a red emissive panel in the PMREM environment built from `RoomEnvironment`). The baked AO in `COLOR_0` may darken crevices. Camera: fov 24, framing so the head's bounding sphere diameter is 0.9 × min(canvas width, height), centred.

- [ ] **Step 1: Write the harness and failing checks.** `tools/check/skull.html`: a 600×750 canvas on a `#06080d` page, a module script that `mountSkull`s it and sets `window.api`. Checks (playwright-cli at `http://127.0.0.1:4000/tools/check/skull.html`, eval after `await window.apiReady`):

```js
async () => {
  const a = window.api, px = async blob => { const b = await createImageBitmap(blob), c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d'); x.drawImage(b, 0, 0); return x.getImageData(0, 0, b.width, b.height); };
  const cover = (d, x0, y0, w, h) => { let n = 0; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (d.data[(y * d.width + x) * 4 + 3] > 8) n++; return n / (w * h); };
  a.setRotation(-0.45, 0); a.setLens(0, 0, 0);
  const still = await px(await a.toImage({ width: 600, height: 750 }));
  const mid = cover(still, 250, 300, 100, 100), corner = cover(still, 0, 0, 40, 40);
  a.pulse(1); const pulsed = cover(await px(await a.toImage({ width: 600, height: 750 })), 250, 300, 100, 100);
  a.setLens(300, 375, 1); a.render();
  const chrome = await px(await a.toImage({ width: 600, height: 750, chrome: true }));
  let red = 0; for (let i = 0; i < chrome.data.length; i += 4) if (chrome.data[i] > chrome.data[i + 1] + 60 && chrome.data[i + 3] > 200) red++;
  a.setLens(0, 0, 0); a.renderer.info.reset(); a.render(); const callsOff = a.renderer.info.render.calls;
  return {
    names: a.jaw.name === 'Mandible' && ['upperL','upperR','lowerL','lowerR'].every(k => a.fangs[k]?.name?.startsWith('Fang_')),
    jawRest: Math.abs(a.jaw.rotation.x - 0.14) < 1e-6,
    dotted: mid > 0.12 && mid < 0.6,           // dots, not a solid fill
    transparentBg: corner === 0,
    pulseGrows: pulsed > mid,
    chromeSolid: cover(chrome, 270, 345, 60, 60) > 0.9,
    chromeRed: red > 50,
    lensOffSkipsChrome: callsOff <= 8,         // one scene pass + composite; tune the bound to the real mesh count, then keep it
    png: (await a.toImage()).type === 'image/png',
  };
}
```

- [ ] **Step 2: Run to verify it fails** (module missing).
- [ ] **Step 3: Implement `skull-shaders.js` and `skull.js`** to the interface and pins above. Keep shader constants (cell size, lens radius, colours) as named uniforms so later stages can tune them.
- [ ] **Step 4: Run the checks.** Expected: all `true`, console clean. Screenshot the harness with lens off and with the lens on the face; look at both: braille reads as a skull with brow and fangs; the chrome circle has visible red in its reflections. Also call `api.resize(358, 448)` and screenshot (phone size).
- [ ] **Step 5: Commit** `git add assets/js/skull.js assets/js/skull-shaders.js tools/check/skull.html && git commit -m "Skull renderer: braille dot shader with chrome lens"`.

### Task 5: Hero behaviour, lazy load, still and fallback (owner: main)

**Files:**
- Create: `assets/js/hero.js`, `assets/site/skull-still.png`
- Modify: `index.html` (one `<script type="module" src="/assets/js/hero.js"></script>` before `</body>`; CSS for the still/canvas crossfade)

**Interfaces:**
- Consumes: `mountSkull` and `SkullApi` from T4; DOM from T1.
- Produces: `export const skullReady` in `hero.js`: `Promise<SkullApi | null>` (null when the still stays). `document.documentElement.dataset.skull` is `"loading"` → `"live"` or `"still"` (and back to `"still"` on context loss). Later stages import `skullReady`.

Behaviour pins:
- Lazy load: after `window` `load`, then `requestIdleCallback` (timeout 1500 ms; `setTimeout(…, 200)` where unsupported), then only once `#skull-stage` is within 300 px of the viewport. Skip (stay `"still"`) when `navigator.connection?.saveData` or a test canvas gives no `webgl2`/`webgl` context. Then `import('/assets/js/skull.js')` and mount a canvas inside `.skull-view` (`aria-hidden="true"`). On success crossfade the still out over 400 ms (instant under reduced motion). On any failure remove the canvas, keep the still, log nothing.
- Follow: `nx = clamp((clientX − stageCentreX) / (innerWidth / 2), −1, 1)`, `ny` likewise with `innerHeight`; targets `yaw = −0.45 + 0.6·nx`, `pitch = 0.22·ny`, from `pointermove` anywhere on the window (mouse/pen). Spring per axis, semi-implicit Euler, stiffness 70, damping 10 (slight overshoot), `dt` clamped to 1/30 s.
- Idle: after 2500 ms with no pointer input, targets become `yaw = −0.45 + 0.28·sin(0.45 t)`, `pitch = 0.06·sin(0.31 t)`.
- Lens: mouse over the stage → `setLens(x, y, s)` with `s` easing to 1 (factor 0.2 per frame); leaving → eases to 0.
- Touch: on the stage, a `pointerType === 'touch'` drag that has moved > 8 px with `|dx| > |dy|` becomes a turn (`yawTarget = startYaw + 0.006·dx`) and carries the lens at the finger; otherwise do nothing so the browser scrolls (`touch-action: pan-y` from T1). On release the lens eases out; idle resumes after 2500 ms.
- Reduced motion: `setRotation(−0.55, −0.06)` once; no RAF loop; render on demand only for lens moves over the stage and on resize. Chrome on hover still works.
- Pause: run the RAF loop only while the stage intersects the viewport and `document.visibilityState === 'visible'`.
- Resize: `ResizeObserver` on `.skull-view` → `api.resize` + render.
- Context loss: `onContextLost` → back to the still, `dataset.skull = "still"`, stop the loop.

- [ ] **Step 1: Write the failing checks** (playwright-cli at `http://127.0.0.1:4000/`, 1440×900 unless stated). Helper: `const api = await (await import('/assets/js/hero.js')).skullReady;`
  - `live`: within 10 s `document.documentElement.dataset.skull === 'live'` and `getComputedStyle(img.skull-still).opacity === '0'`.
  - `lazy`: `performance.getEntriesByType('resource').filter(e => /three\.core|skull\.glb|skull\.js/.test(e.name)).every(e => e.startTime >= performance.getEntriesByType('navigation')[0].loadEventEnd)`.
  - `follow`: `mousemove 5 450`, wait 1500 ms, read `api.head.rotation.y` (a); `mousemove 1435 450`, wait 1500 ms (b); `b − a > 0.5`.
  - `idle`: no input for 4 s; two reads 500 ms apart differ.
  - `pause`: scroll to `#contact`; `api.renderer.info.render.frame` unchanged over 1 s.
  - `reduced`: `set-reduced-motion reduce`, reload, wait for live; `mousemove 5 450` then `1435 450`; `Math.abs(api.head.rotation.y + 0.55) < 1e-6` throughout; hovering the stage centre changes the canvas pixels (lens works).
  - `touch`: dispatch synthetic `PointerEvent`s with `pointerType: 'touch'` on the stage: a 120 px horizontal drag changes `head.rotation.y` by > 0.3 after 1 s; a 120 px vertical drag changes it by < 0.02; `getComputedStyle(stage).touchAction === 'pan-y'`.
  - `nowebgl`: `run-code` with `page.addInitScript` that makes `getContext` return null for `/webgl/`, then `page.goto`; after 5 s `dataset.skull === 'still'`, still visible, `console error` empty.
  - `noglb`: `route '**/skull.glb'` to abort, reload; `dataset.skull === 'still'`, `console error` empty.
  - `ctxloss`: once live, `api.renderer.getContext().getExtension('WEBGL_lose_context').loseContext()`; within 1 s `dataset.skull === 'still'` and the still is visible.
  - `resize`: live at 1440, `resize 390 844`, wait 500 ms: canvas CSS box equals `.skull-view` box (±1 px), no horizontal overflow; back to 1440, same.
- [ ] **Step 2: Run to verify they fail** (no `hero.js`).
- [ ] **Step 3: Implement `hero.js`** to the pins above and add its script tag and the crossfade CSS to `index.html`.
- [ ] **Step 4: Make the still.** With the page live at 1440×900 and reduced motion on (fixed pose), run `api.toImage({ width: 960, height: 1200 })`, return it as a data URL from `playwright-cli eval`, and decode it with Python into `assets/site/skull-still.png`. Keep it ≤ 250 KB (if larger, re-encode with `pngquant` if present, or lower to 768×960 and update the `<img>` width/height).
- [ ] **Step 5: Run all checks.** Expected: all pass. Then screenshots: 1440×900 (still, then live with the lens on the face) and 390×844 (still, live); look at each: two columns fill the width on desktop, phone order is copy, buttons, skull, sigil; credit readable and covering nothing; "see my work" still reachable without touching the skull.
- [ ] **Step 6: Commit** `git add assets/js/hero.js assets/site/skull-still.png index.html && git commit -m "Hero: lazy-loaded braille skull with follow, sway, touch turn and still fallback"`.

### Checkpoint A: stage 1 review (fresh opus reviewer, wrote none of T1 to T5)

Reads the spec, this plan and `git diff c2c69c4..HEAD`. Re-runs every check in T1, T2 (`--final`), T4 and T5 itself, both widths, plus: keyboard tab order through the hero, reduced motion, Review Focus items 2, 4, 5, and a `performance-and-web-vitals` pass (LCP element is text or the still, not the canvas; three and the GLB requested after `load`). Fix list goes back to main (index.html, hero.js) or opus (model, skull.js). Stage 2 starts only when this passes.

---

## Stage 2: project rail

### Task 6: Pinned horizontal project rail (owner: main)

**Files:**
- Create: `assets/js/rail.js`
- Modify: `index.html` (`#work` markup lines 316-409, work CSS lines 184-211, one module script tag)

**Interfaces:**
- Consumes: `assets/vendor/gsap/*.min.js` from T1 (loaded by `rail.js` only in pinned mode, by injecting classic `<script>` tags in order and awaiting their `load`).
- Produces (`assets/js/rail.js`):
  ```js
  export const PANELS = ['p-draftdrill', 'p-nimana', 'p-campus', 'p-ohrin'];
  export function jumpTo(target, { instant = false } = {}) // target: index 0..3 or a PANELS id; brings that panel fully into view in every mode
  ```
  `document.documentElement.dataset.rail` is `"pinned"`, `"swipe"` or `"stacked"`. Stage 6 shards call `jumpTo`.

Markup: inside `#work .wrap`: the existing section head, then `.rail` > `.rail-view` > `.rail-track` > four `article.panel.card` with the ids above, in order draftdrill, NiMana, Campus Marketplace, Ohrin, each keeping its current screenshot (`.win`), heading, body text, facts or stack line, links and note verbatim; drop the `reveal` class inside the rail. After `.rail-view`: `nav.rail-strip[aria-label="projects"]` with an `ol` of four `a[href="#p-…"]` items (`01 draftdrill`, `02 NiMana`, `03 Campus Marketplace`, `04 Ohrin`), the current one with `aria-current="true"`. Without JavaScript the strip links are plain in-page anchors.

Modes:
- `stacked` (default CSS, also with `prefers-reduced-motion: reduce`, and when scripts don't run): panels one under another, full width.
- `swipe` (`.js`, max-width 56rem, motion allowed; CSS only plus the strip's current-marker via IntersectionObserver): `.rail-track` is `display:flex; overflow-x:auto; scroll-snap-type:x mandatory; overscroll-behavior-x:contain`, panels `flex:0 0 88%`, `scroll-snap-align:start`. No pinning.
- `pinned` (min-width 56.01rem **and** min-height 44rem, motion allowed, GSAP loaded; use `gsap.matchMedia` so leaving the query reverts): pin `#work` from `top ${header.offsetHeight}px` for a distance equal to `track.scrollWidth − view.clientWidth`, scrubbing the track's `x` from 0 to minus that distance. Panels each 88% of `.rail-view` width with a 1.5rem gap, so the next one peeks in from the right. Snap to `1/3` (duration 0.2 to 0.5 s). The pinned section is `height: calc(100svh − header)` as a grid (head, rail, strip); each panel lays out screenshot and copy side by side (7fr/5fr) and must fit its text without clipping. `.rail-view { overflow: clip }` so focus can't scroll it sideways. `#work { scroll-margin-top: <header height> }` so `#work` links land exactly on the pin start (first panel). Current panel = `Math.round(progress·3)`.
- `jumpTo`: pinned: `window.scrollTo({ top: st.start + (i / 3)·(st.end − st.start), behavior: instant ? 'instant' : 'smooth' })`; swipe: `track.scrollTo({ left: panel.offsetLeft − track.offsetLeft, behavior })`; stacked: `panel.scrollIntoView({ behavior, block: 'start' })`. Strip clicks call it (prevent default in pinned and swipe modes).
- Focus: `focusin` on `.rail-track` → `jumpTo(panelOf(target), { instant: true })`.

- [ ] **Step 1: Write the failing checks** (playwright-cli, `http://127.0.0.1:4000/`). `vis(id)` = the panel's rect is fully inside `0..innerWidth` horizontally.
  - `pinned` (1440×900): `dataset.rail === 'pinned'`; after `location.hash = '#work'` and 800 ms: `vis('p-draftdrill')`, `p-nimana` left < `innerWidth` (peeks), strip item 1 has `aria-current`.
  - `scroll`: `scrollBy` the pin distance; after 1 s `vis('p-ohrin')` and strip item 4 current; scrolling further reaches `#writing` with no gap: `#writing` top equals the pin spacer bottom (±1 px).
  - `strip`: click strip item 3; after 1.5 s `vis('p-campus')`.
  - `keyboard`: from `#work`, press Tab until `document.activeElement` is inside `#p-campus`; it and its panel are fully in view each time.
  - `fits`: at 1440×900 and 1366×768 every panel has `scrollHeight ≤ clientHeight + 1` and every link in it has a non-zero rect inside the panel.
  - `short`: at 1280×640, `dataset.rail !== 'pinned'` and no `.pin-spacer` exists.
  - `swipe` (390×844): `dataset.rail === 'swipe'`, no `.pin-spacer`, `track.scrollWidth > track.clientWidth`, `getComputedStyle(track).scrollSnapType` starts with `x`, `documentElement.scrollWidth ≤ innerWidth`; `jumpTo(3)` then 1 s: `vis('p-ohrin')` within the track.
  - `reduced`: `set-reduced-motion reduce`, reload at 1440×900: `dataset.rail === 'stacked'`, the four panels have equal `left` and increasing `top`.
  - `noscript`: `route '**/assets/js/rail.js'` abort, reload: panels stacked as above; and with `run-code` in a new context `{ javaScriptEnabled: false }`: panels stacked, strip links are anchors.
  - `resize`: load at 1440×900, `resize 390 844`, then `resize 1440 900`: modes go pinned → swipe → pinned, exactly one `.pin-spacer` at the end, `track` transform is none in swipe mode.
  - `deeplink`: open `/#contact` fresh at 1440×900; after 1.5 s the "get in touch" heading is in the viewport. Same for `/#writing`.
  - `console error` empty throughout.
- [ ] **Step 2: Run to verify they fail.**
- [ ] **Step 3: Rebuild the `#work` markup and CSS** as above (remove the old `.feature`, `.feature-flip`, `.pair` rules that no longer apply).
- [ ] **Step 4: Implement `rail.js`** and add `<script type="module" src="/assets/js/rail.js"></script>`. Call `ScrollTrigger.refresh()` after `document.fonts.ready` and after the hero still has loaded, so the pin start is measured after layout settles.
- [ ] **Step 5: Run all checks.** Expected: all pass. Screenshots at 1440×900 (first panel, mid-rail, last panel) and 390×844 (swipe); look: panels fill the width, nothing clipped, strip readable, the next panel visibly peeks.
- [ ] **Step 6: Commit** `git add assets/js/rail.js index.html && git commit -m "Work: pinned horizontal project rail with project strip"`.

### Checkpoint B: stage 2 review (fresh opus reviewer, wrote none of T6)

Reads the spec and `git diff <checkpoint A commit>..HEAD`. Re-runs every T6 check plus T5's `live`, `lazy` and `pause` (the rail must not break the hero), keyboard path through the whole page, Review Focus 1 to 3, and checks no copy changed outside the rail markup move. Fixes go back to main.
