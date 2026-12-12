# Stage 3: drag handles, measurement overlay, expressions

Agreed with Adam, 12 Dec 2026.

## Decisions
- Handles: **jaw, four fangs, head turn**. Hooks: `api.jaw`, `api.fangs.*`, `api.setRotation`.
- Overlay: **technical drawing** (dashed leaders, ticks, callouts) in the site's red/white, live readouts (mm, degrees).
- On release: **the pose stays** (reset button). Stage 5 (save as PNG) exports whatever is left.
- Touch: same handles, 44 px hit areas; the page still scrolls normally off the skull.
- **Expressions** (planned): **angry with fangs by default, exactly as the site looks now** (changed from neutral, 12 Dec). A picker offers neutral, sad, confused, suspicious (one brow raised), more later.

## Expressions: approach
The angry brow is baked into `skull.glb` by `furrow_brow()` (a weight function of x, y, z times drop/forward). Make it runtime instead:
1. Re-export the GLB with the brow **neutral** (no furrow).
2. Move the same weight function into the skull vertex shader. Uniforms per side (L/R): inner drop, inner forward, outer lift. An expression is a preset of those numbers, blended with a spring. Costs no model size (GLB is 1.17 of 1.2 MB).
3. Angry = the old baked numbers (drop 9 mm, forward 5 mm), so it must look identical.
4. Suspicious = left and right differ. Confused = asymmetric plus a lifted outer brow. Sad = inner brow up, outer down.
5. Update `glb-contract.mjs` (brow checks become "neutral") and add a shader-side check.
Open: jaw and fang poses per expression (e.g. sad = jaw slightly lower)? Default no.

## Order
3a handles + overlay (no model change) -> 3b expressions (model re-export + shader, Opus) -> reviewer per sub-stage.
Public-site note: the default look does not change (angry, fangs). The GLB is exported neutral and the shader applies the angry preset on load, so 3b must be pixel-compared against the current hero before it ships.
