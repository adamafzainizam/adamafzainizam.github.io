// Stage 3a: drag handles on the jaw, the four fangs and the head turn, with a technical-drawing overlay.
// hero.js imports this once the skull is live and calls update() after every frame it draws.
// The pose stays on release; the reset button (shown only while posed) puts everything back.
// Where things go on screen is decided by layoutHandles() in handle-math.js (tested on the real model).

import {
  JAW, FANG, HEAD, HIT, jawReadout, fangReadout, headReadout, jawFromDrag, fangScaleFromDrag, headFromDrag,
  stepJaw, stepFang, stepHead, isPosed, layoutHandles,
} from './handle-math.js';

const FANGS = ['upperL', 'upperR', 'lowerL', 'lowerR'];
const LABEL = {
  jaw: 'jaw', head: 'head turn',
  upperL: 'upper left fang', upperR: 'upper right fang', lowerL: 'lower left fang', lowerR: 'lower right fang',
};
const DEG = 180 / Math.PI;
const SVG = 'http://www.w3.org/2000/svg';
// Arrow keys: Up and Right raise the value (open the jaw, lengthen a fang, turn the head to screen right).
const KEY_DIR = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 };
const f = n => n.toFixed(1);
const seg = (a, b) => `M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}`;

function make(tag, attrs, text) {
  const el = tag === 'path' || tag === 'svg' || tag === 'g' ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text) el.textContent = text;
  return el;
}

// pose: { hold(yaw), release(), yaw(), held(), grab(on), redraw(), resetFace?() } from hero.js.
export function mountHandles({ stage, view, api, pose }) {
  const ids = ['jaw', ...FANGS.filter(k => api.fangs[k]), 'head'];
  const overlay = make('div', { class: 'skull-overlay', role: 'group', 'aria-label': 'pose the skull' });
  const svg = make('svg', { class: 'skull-lines', 'aria-hidden': 'true' });
  overlay.append(svg);
  const parts = {};
  for (const id of ids) {
    const g = make('g', { 'data-for': id });
    const dash = make('path', { class: 'dash' }), solid = make('path', { class: 'tick' });
    g.append(dash, solid);
    svg.append(g);
    const handle = make('div', {
      class: 'skull-handle', role: 'slider', tabindex: '0', 'data-handle': id, 'aria-label': LABEL[id],
      'aria-orientation': id === 'head' ? 'horizontal' : 'vertical',
    });
    const callout = make('span', { class: 'skull-callout', 'data-for': id, 'aria-hidden': 'true' });
    overlay.append(handle, callout);
    parts[id] = { handle, callout, dash, solid, text: '', aria: '', d: '' };
  }
  const reset = make('button', { type: 'button', class: 'skull-reset tag', hidden: '' }, 'reset');
  overlay.append(reset);
  view.after(overlay);

  const scales = () => FANGS.map(k => api.fangScale(k));
  const posed = () => isPosed({ jaw: api.jaw.rotation.x, scales: scales(), heldYaw: pose.held() });

  // Only lay things out while the overlay can be seen: hovered, focused, posed, dragged, or a screen with no hover.
  const noHover = window.matchMedia?.('(hover: none)');
  let hovering = false, focused = false, drag = null, wasPosed = null;
  const shown = () => hovering || focused || drag || wasPosed || noHover?.matches;

  // Slider values in the units the readouts use. The head reports the held yaw, not the spring on its way there.
  function aria(id) {
    if (id === 'jaw') {
      const x = api.jaw.rotation.x;
      return [(JAW.min - JAW.rest) * DEG, (JAW.max - JAW.rest) * DEG, Math.round((x - JAW.rest) * DEG), jawReadout(x)];
    }
    if (id === 'head') {
      const y = pose.held() ?? api.head.rotation.y;
      return [HEAD.min * DEG, HEAD.max * DEG, Math.round(y * DEG), headReadout(y)];
    }
    const mm = api.fangLength(id), base = api.fangBaseMm(id);
    return [base * FANG.min, base * FANG.max, +mm.toFixed(1), `${LABEL[id]} ${fangReadout(mm)}`];
  }
  function readout(id) {
    if (id === 'jaw') return jawReadout(api.jaw.rotation.x);
    if (id === 'head') return headReadout(api.head.rotation.y);
    return `fang ${fangReadout(api.fangLength(id))}`;
  }

  // Hidden handles still count towards the page's width, so a new canvas size is laid out even while hidden.
  // Watch the canvas, not the view: a frame can run after the view has changed but before the renderer has resized.
  let laidW = 0, laidH = 0;
  function update() {
    const isP = posed();
    if (isP !== wasPosed) {
      wasPosed = isP;
      overlay.toggleAttribute('data-posed', isP);
      reset.hidden = !isP;
    }
    const { width: w, height: h } = api.renderer.domElement;
    if (!shown() && w === laidW && h === laidH) return;
    laidW = w; laidH = h;
    const a = api.anchors(), L = layoutHandles(a, a.w, a.h);
    for (const id of ids) {
      const part = parts[id], { anchor, handle, callout } = L[id], side = callout.side;
      let dash = '', solid = '';
      if (id === 'jaw') {
        dash = seg(a.hinge, anchor);                                           // the jaw's radius
      } else if (id === 'head') {
        const c = a.centre;
        dash = seg(anchor, c);                                                 // centre line
        solid = `M${f(c.x - 6)} ${f(c.y)}h12M${f(c.x)} ${f(c.y - 6)}v12`;     // centre mark
      } else {
        // Dimension line beside the fang: 10 px out on the callout's side, ticks at both ends, dashed extensions.
        const { gum, tip } = a.fangs[id];
        const dx = tip.x - gum.x, dy = tip.y - gum.y, len = Math.hypot(dx, dy) || 1;
        let nx = -dy / len, ny = dx / len;
        if (nx * side < 0) { nx = -nx; ny = -ny; }
        const at = (p, o) => ({ x: p.x + nx * o, y: p.y + ny * o });
        dash = seg(gum, at(gum, 13)) + seg(tip, at(tip, 13));
        solid = seg(at(gum, 10), at(tip, 10)) + seg(at(gum, 6), at(gum, 14)) + seg(at(tip, 6), at(tip, 14));
      }
      if (Math.hypot(handle.x - anchor.x, handle.y - anchor.y) > 1) dash += seg(anchor, handle); // leader

      part.handle.style.transform = `translate(${f(handle.x - HIT / 2)}px, ${f(handle.y - HIT / 2)}px)`;
      part.callout.style.transform = `translate(${f(callout.x)}px, ${f(callout.y)}px) translate(${side > 0 ? 0 : side < 0 ? -100 : -50}%, -50%)`;
      if (part.callout.dataset.side !== String(side)) part.callout.dataset.side = side;
      const d = dash + '|' + solid;
      if (d !== part.d) { part.d = d; part.dash.setAttribute('d', dash || 'M0 0'); part.solid.setAttribute('d', solid || 'M0 0'); }
      const text = readout(id);
      if (text !== part.text) { part.text = text; part.callout.textContent = text; }
      const [min, max, now, valueText] = aria(id);
      if (valueText !== part.aria) {
        part.aria = valueText;
        part.handle.setAttribute('aria-valuemin', String(Math.round(min * 10) / 10));
        part.handle.setAttribute('aria-valuemax', String(Math.round(max * 10) / 10));
        part.handle.setAttribute('aria-valuenow', String(now));
        part.handle.setAttribute('aria-valuetext', valueText);
      }
    }
  }

  // Dragging: pointer capture on the handle, so a drag can leave the stage and the page doesn't scroll.
  const onDown = e => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = e.currentTarget, id = el.dataset.handle;
    e.stopPropagation(); // the stage's own touch turn must not start
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.focus({ preventScroll: true });
    el.classList.add('is-active');
    overlay.setAttribute('data-active', '');
    pose.grab(true);
    const a = api.anchors();
    drag = {
      id, pid: e.pointerId, x: e.clientX, y: e.clientY, moved: false,
      jaw: api.jaw.rotation.x, yaw: pose.yaw(),
      scale: id in api.fangs ? api.fangScale(id) : 1, fang: a.fangs[id],
      arm: Math.hypot(a.chin.x - a.hinge.x, a.chin.y - a.hinge.y),
    };
  };
  const onMove = e => {
    if (!drag || e.pointerId !== drag.pid) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 2) return;
    drag.moved = true;
    if (drag.id === 'jaw') api.jaw.rotation.x = jawFromDrag(drag.jaw, dy, drag.arm);
    else if (drag.id === 'head') pose.hold(headFromDrag(drag.yaw, dx));
    else {
      // The tip moves by the pointer's travel (the handle stands off the tip), along the fang's axis.
      const { gum, tip } = drag.fang;
      api.setFangScale(drag.id, fangScaleFromDrag(drag.scale, gum, tip, { x: tip.x + dx, y: tip.y + dy }));
    }
    pose.redraw();
  };
  const onUp = e => {
    if (!drag || e.pointerId !== drag.pid) return;
    parts[drag.id].handle.classList.remove('is-active');
    overlay.removeAttribute('data-active');
    drag = null;
    pose.grab(false);
    pose.redraw();
  };

  function resetOne(id) {
    if (id === 'jaw') api.jaw.rotation.x = JAW.rest;
    else if (id === 'head') pose.release();
    else api.setFangScale(id, 1);
  }
  const onKey = e => {
    const id = e.currentTarget.dataset.handle, dir = KEY_DIR[e.key];
    if (e.key === 'Home') resetOne(id);
    else if (!dir) return;
    else if (id === 'jaw') api.jaw.rotation.x = stepJaw(api.jaw.rotation.x, dir);
    else if (id === 'head') pose.hold(stepHead(pose.yaw(), dir));
    else api.setFangScale(id, stepFang(api.fangScale(id), api.fangBaseMm(id), dir));
    e.preventDefault();
    pose.redraw();
  };
  for (const id of ids) {
    const h = parts[id].handle;
    h.addEventListener('pointerdown', onDown);
    h.addEventListener('pointermove', onMove);
    h.addEventListener('pointerup', onUp);
    h.addEventListener('pointercancel', onUp);
    h.addEventListener('lostpointercapture', onUp);
    h.addEventListener('keydown', onKey);
  }
  reset.addEventListener('click', () => {
    const hadFocus = document.activeElement === reset;
    for (const id of ids) resetOne(id);
    pose.resetFace?.(); // the face alone doesn't count as posed, or the lines would stay up for it
    pose.redraw();
    if (hadFocus) parts.jaw.handle.focus({ preventScroll: true }); // the button hides itself
  });

  const onEnter = () => { hovering = true; update(); };
  const onLeave = () => { hovering = false; };
  stage.addEventListener('pointerenter', onEnter);
  stage.addEventListener('pointerleave', onLeave);
  overlay.addEventListener('focusin', () => { focused = true; update(); });
  overlay.addEventListener('focusout', () => { focused = false; });

  hovering = true; // lay out once now, so nothing jumps when the overlay first fades in
  update();
  hovering = stage.matches(':hover');
  return {
    update,
    destroy() {
      stage.removeEventListener('pointerenter', onEnter);
      stage.removeEventListener('pointerleave', onLeave);
      overlay.remove();
    },
  };
}
