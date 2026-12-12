// Stage 3a: drag handles on the jaw, the four fangs and the head turn, with a technical-drawing overlay.
// hero.js imports this once the skull is live and calls update() after every frame it draws.
// The pose stays on release; the reset button (shown only while posed) puts everything back.

import {
  JAW, FANG, HEAD, jawReadout, fangReadout, headReadout, jawFromDrag, fangScaleFromDrag, headFromDrag,
  stepJaw, stepFang, stepHead, isPosed,
} from './handle-math.js';

const FANGS = ['upperL', 'upperR', 'lowerL', 'lowerR'];
const LABEL = {
  jaw: 'jaw', head: 'head turn',
  upperL: 'upper left fang', upperR: 'upper right fang', lowerL: 'lower left fang', lowerR: 'lower right fang',
};
const DEG = 180 / Math.PI;
const HALF = 22;          // half the 44 px hit area
const CALLOUT_W = 96;     // room kept for a callout when clamping it inside the stage
const SVG = 'http://www.w3.org/2000/svg';

// What each arrow key does: +1 opens the jaw, lengthens a fang, turns the head to screen right.
const KEY_DIR = {
  jaw: { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 },
  fang: { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 },
  head: { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 },
};

function make(tag, attrs, text) {
  const el = tag === 'path' || tag === 'svg' || tag === 'g' ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text) el.textContent = text;
  return el;
}

// pose: { hold(yaw), release(), yaw(), held(), grab(on), redraw() } from hero.js.
export function mountHandles({ view, api, pose }) {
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
    parts[id] = { handle, callout, dash, solid, text: '', d: '' };
  }
  const reset = make('button', { type: 'button', class: 'skull-reset tag', hidden: '' }, 'reset');
  overlay.append(reset);
  view.after(overlay);

  // Cached overlay size, so update() only writes to the DOM.
  let W = view.clientWidth, H = view.clientHeight;
  const ro = new ResizeObserver(() => { W = overlay.clientWidth; H = overlay.clientHeight; });
  ro.observe(overlay);

  const kind = id => (id === 'jaw' || id === 'head' ? id : 'fang');
  const scales = () => FANGS.map(k => api.fangScale(k));
  const posed = () => isPosed({ jaw: api.jaw.rotation.x, scales: scales(), heldYaw: pose.held() });

  // Slider values in the units the readouts use.
  function aria(id) {
    if (id === 'jaw') {
      return [(JAW.min - JAW.rest) * DEG, (JAW.max - JAW.rest) * DEG, Math.round((api.jaw.rotation.x - JAW.rest) * DEG), jawReadout(api.jaw.rotation.x)];
    }
    if (id === 'head') {
      const y = api.head.rotation.y;
      return [HEAD.min * DEG, HEAD.max * DEG, Math.round(y * DEG), headReadout(y)];
    }
    const base = api.fangBaseMm(id), mm = api.fangLength(id);
    return [base * FANG.min, base * FANG.max, +mm.toFixed(1), `${LABEL[id]} ${fangReadout(mm)}`];
  }
  function readout(id) {
    if (id === 'jaw') return jawReadout(api.jaw.rotation.x);
    if (id === 'head') return headReadout(api.head.rotation.y);
    return `fang ${fangReadout(api.fangLength(id))}`;
  }

  let wasPosed = null;
  function update() {
    const a = api.anchors(), c = a.centre;
    const sideOf = p => (p.x >= c.x ? 1 : -1);
    for (const id of ids) {
      const part = parts[id];
      let p, side, call, dash, solid = '';
      const f = n => n.toFixed(1);
      if (id === 'jaw') {
        p = a.chin; side = sideOf(p);
        call = { x: p.x + side * 48, y: p.y + 36 };
        dash = `M${f(a.hinge.x)} ${f(a.hinge.y)}L${f(p.x)} ${f(p.y)}`;                       // the jaw's radius
      } else if (id === 'head') {
        p = a.crown; side = sideOf(p) || 1;
        call = { x: p.x + side * 40, y: p.y - 30 };
        dash = `M${f(p.x)} ${f(p.y)}L${f(c.x)} ${f(c.y)}`;                                    // centre line
        solid = `M${f(c.x - 6)} ${f(c.y)}L${f(c.x + 6)} ${f(c.y)}M${f(c.x)} ${f(c.y - 6)}L${f(c.x)} ${f(c.y + 6)}`; // centre mark
      } else {
        const { gum, tip } = a.fangs[id];
        p = tip; side = sideOf(tip);
        call = { x: tip.x + side * 64, y: tip.y + (id.startsWith('upper') ? -26 : 26) };
        // Dimension line beside the fang: offset 10 px outward, ticks at both ends, dashed extension lines.
        const dx = tip.x - gum.x, dy = tip.y - gum.y, len = Math.hypot(dx, dy) || 1;
        let nx = -dy / len, ny = dx / len;
        if (nx * side < 0) { nx = -nx; ny = -ny; }
        const o = 10, t = 4;
        const g1 = { x: gum.x + nx * o, y: gum.y + ny * o }, t1 = { x: tip.x + nx * o, y: tip.y + ny * o };
        dash = `M${f(gum.x)} ${f(gum.y)}L${f(g1.x + nx * 3)} ${f(g1.y + ny * 3)}M${f(tip.x)} ${f(tip.y)}L${f(t1.x + nx * 3)} ${f(t1.y + ny * 3)}`;
        solid = `M${f(g1.x)} ${f(g1.y)}L${f(t1.x)} ${f(t1.y)}`
          + `M${f(g1.x - nx * t)} ${f(g1.y - ny * t)}L${f(g1.x + nx * t)} ${f(g1.y + ny * t)}`
          + `M${f(t1.x - nx * t)} ${f(t1.y - ny * t)}L${f(t1.x + nx * t)} ${f(t1.y + ny * t)}`;
      }
      // Keep the callout inside the stage; the leader runs from the anchor to the callout's edge.
      call.x = side > 0 ? Math.min(call.x, W - CALLOUT_W) : Math.max(call.x, CALLOUT_W);
      call.y = Math.min(Math.max(call.y, 10), H - 10);
      dash += `M${f(p.x)} ${f(p.y)}L${f(call.x)} ${f(call.y)}`;

      part.handle.style.transform = `translate(${f(p.x - HALF)}px, ${f(p.y - HALF)}px)`;
      part.callout.style.transform = `translate(${f(call.x)}px, ${f(call.y)}px) translate(${side > 0 ? 0 : -100}%, -50%)`;
      if (part.callout.dataset.side !== String(side)) part.callout.dataset.side = side;
      const d = dash + '|' + solid;
      if (d !== part.d) { part.d = d; part.dash.setAttribute('d', dash); part.solid.setAttribute('d', solid || 'M0 0'); }
      const text = readout(id);
      if (text !== part.text) {
        part.text = text;
        part.callout.textContent = text;
        const [min, max, now, valueText] = aria(id);
        part.handle.setAttribute('aria-valuemin', String(Math.round(min * 10) / 10));
        part.handle.setAttribute('aria-valuemax', String(Math.round(max * 10) / 10));
        part.handle.setAttribute('aria-valuenow', String(now));
        part.handle.setAttribute('aria-valuetext', valueText);
      }
    }
    const isP = posed();
    if (isP !== wasPosed) {
      wasPosed = isP;
      overlay.toggleAttribute('data-posed', isP);
      reset.hidden = !isP;
    }
  }

  // Dragging: pointer capture on the handle, so a drag can leave the stage and the page doesn't scroll.
  let drag = null;
  const onDown = e => {
    const id = e.currentTarget.dataset.handle;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation(); // the stage's own touch turn must not start
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.classList.add('is-active');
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
    const k = kind(drag.id);
    if (k === 'jaw') api.jaw.rotation.x = jawFromDrag(drag.jaw, dy, drag.arm);
    else if (k === 'head') pose.hold(headFromDrag(drag.yaw, dx));
    else {
      // Move the tip by the pointer's travel, so grabbing the handle off-centre doesn't jump.
      const { gum, tip } = drag.fang;
      api.setFangScale(drag.id, fangScaleFromDrag(drag.scale, gum, tip, { x: tip.x + dx, y: tip.y + dy }));
    }
    pose.redraw();
  };
  const onUp = e => {
    if (!drag || e.pointerId !== drag.pid) return;
    parts[drag.id].handle.classList.remove('is-active');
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
    const id = e.currentTarget.dataset.handle, k = kind(id);
    if (e.key === 'Home') resetOne(id);
    else {
      const dir = KEY_DIR[k][e.key];
      if (!dir) return;
      if (k === 'jaw') api.jaw.rotation.x = stepJaw(api.jaw.rotation.x, dir);
      else if (k === 'head') pose.hold(stepHead(pose.yaw(), dir));
      else api.setFangScale(id, stepFang(api.fangScale(id), api.fangBaseMm(id), dir));
    }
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
    pose.redraw();
    if (hadFocus) parts.jaw.handle.focus({ preventScroll: true }); // the button hides itself
  });

  update();
  return {
    update,
    destroy() {
      ro.disconnect();
      overlay.remove();
    },
  };
}
