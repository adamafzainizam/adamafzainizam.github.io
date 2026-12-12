# Playground portfolio: skull hero and project rail

Date: 11 Dec 2026. Branch: `playground`. Covers stages 1 and 2.

## Goal

Turn the scroll-only portfolio into something you can play with, while the work stays easy to find without playing with anything.

## Roadmap

Built in this order, each stage working before the next starts.

1. Braille skull hero (this spec)
2. Pinned horizontal project rail (this spec)
3. Drag handles on jaw and fangs with live readouts, plus a technical-drawing measurement overlay
4. Beat pad: step sequencer that pulses the skull and dots, silent until play is pressed (plain Web Audio)
5. Save the visitor's skull as PNG
6. Chrome shards orbiting the skull, one per project; clicking one jumps to it in the rail
7. Blueprint mode: a toggle that redraws the whole site as a technical drawing

Stages 3 to 7 get their own design pass later.

## Taste

- Modern y2k, cybersigilism, chrome, braille textures, dark vampire (refs: fakemink, 2hollis). Clean and minimal read as soulless and vibe-coded.
- No centred layouts or empty side margins. Fill the width, give ornaments their own grid cells so they cover nothing, measure spacing instead of eyeballing it.
- Helvetica only (system stack).
- Sigils: only the supplied images in `assets/site/sig-*.png`, no symmetrical or generated ones.
- Existing palette: dark denim, chrome, one red accent, square corners.
- Copy is lowercase, first person, casual, no em-dashes. Hobbies that may be mentioned: MMA (BJJ, kickboxing), used to produce music, technical drawing at SMK, wants a degree and career in AI. Nothing else invented.
- No phone number anywhere on the site.

## Rules

- Work is easy to find without interacting with the skull.
- Works on phones, respects `prefers-reduced-motion`, 3D is lazy-loaded.
- No push until Adam says so (pushing `main` deploys the live site).

## Stage 1: skull hero

### Layout

Desktop, two columns filling the width:

- Left: status line, name, lede, "see my work" and "get in touch" buttons; below them the hero sigil in its own cell.
- Right: the skull stage, spanning both left rows, with the model credit in its bottom corner.

Phone (one column): status, name, lede, buttons, skull, sigil.

The draftdrill screenshot and its pixel-resolve effect leave the hero.

### Skull model

Source: `~/Documents/james-chin-portfolio` (read only). `public/models/head.glb` has meshes `Skull`, `Mandible`, `Teeth_Upper`, `Teeth_Lower`, `Skin`; the Blender source is `tools/blender/head.blend`. Work on a copy.

- Drop `Skin` and all shape keys.
- Furrow the brow ridges into an angry V: inner ends pulled down and forward. Not anatomically correct on purpose.
- Fangs: classic vampire, double set. Upper canines stretched to about twice their length, sharp, slightly curved; a smaller matching lower pair. Each fang is a separate named mesh with its origin at the gumline, so stage 3 can drag it.
- Jaw stays a separate mesh (`Mandible` with lower teeth and lower fangs), pivoting at the condyles, for stage 3 and 4.
- Export a compressed GLB into this repo.
- Credit on the site: Skull and mandible adapted from "Visible Human Male Skull" (NIH 3D, 3DPX-012260), from the NLM Visible Human Project, licensed CC BY. Modified. Link: https://3d.nih.gov/entries/3DPX-012260

### Rendering

three.js renders the skull offscreen; a shader turns it into a grid of braille cells (2×4 dots), dot size and brightness following the lighting. A soft circle around the pointer blends into a polished chrome render with red in its reflections. The background braille field stays.

### Behaviour

- Head turns to follow the cursor with a springy lag; slow sway when idle.
- Touch: horizontal drag on the stage turns the skull and carries the chrome circle. Vertical swipes still scroll the page.
- Reduced motion: fixed three-quarter pose, no follow or sway. Chrome on hover still works.
- A still image of the braille skull shows immediately; three.js and the model load afterwards and replace it. If WebGL or loading fails, the still stays.
- Rendering pauses when the stage is off screen or the tab is hidden.

## Stage 2: project rail

- The work section pins; vertical scroll slides four equal panels sideways (GSAP ScrollTrigger): draftdrill, NiMana, Campus Marketplace, Ohrin. The next panel peeks in from the right.
- Each panel keeps today's screenshot, text, facts and links.
- A strip along the bottom names all four projects, marks the current one, and jumps to any of them on click. The same jump function is what stage 6 shards call.
- `#work` links land on the first panel.
- Phone: no pinning; native horizontal swipe with scroll snap.
- Reduced motion, or scripts unavailable: the four projects stacked vertically.
- Keyboard focus on a link in an off-screen panel brings that panel into view.

Writing, about, contact and footer are unchanged, apart from the model credit.

## Code layout

`index.html` stays the page. The skull and rail code live in separate files under `assets/js/`, libraries are self-hosted under `assets/vendor/`, the model under `assets/models/`. No build step. `docs/` and tooling files are excluded from the Jekyll build.

The skull module exposes what later stages need: jaw and fang meshes, a pulse input, a render-to-image call.

## Verification

Serve the folder locally; screenshot desktop width and a 390px iframe (the Chrome window cannot be resized). Check: console clean, no horizontal overflow, reduced motion, keyboard path through the rail, the no-WebGL fallback, and that the 3D is not requested before the page is usable. Each stage is reviewed by a fresh reviewer that did not write it.
