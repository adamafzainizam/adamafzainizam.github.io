// Stage 7: blueprint mode. A button in the header redraws the whole page as a technical drawing, and back.
// The look itself is CSS, under html[data-look="blueprint"]. This file adds the button, the page's dimensions
// and the change of look; blueprint-skull.js draws the skull. Everyone starts in chrome.

import { skullReady } from '/assets/js/hero.js';
import { dimH, dimV } from './blueprint-math.js';

const root = document.documentElement;
const view = document.querySelector('.skull-view');
const theme = document.querySelector('meta[name="theme-color"]');
const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
const isOn = () => root.dataset.look === 'blueprint';

let api = null, drawing = null, loading = null;
// Gets the skull's drawing ready. Without WebGL there is none, and the CSS shows a still of it.
function loadDrawing() {
  if (!api) return null;
  return loading ??= import('./blueprint-skull.js')
    .then(({ mountDrawing }) => { drawing = mountDrawing({ api, view }); })
    .catch(e => { console.warn('blueprint: still drawing', e); });
}
function showDrawing() {
  if (!drawing || root.dataset.skull !== 'live') return;
  if (isOn()) drawing.on(); else drawing.off();
  root.toggleAttribute('data-drawing', isOn());
}
skullReady.then(async a => {
  api = a;
  if (isOn() && api) { await loadDrawing(); showDrawing(); }
});

// ---- dimensions on the page: the real size, in CSS px, of the name, the email and each project's frame
function textBox(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect();
}
const dims = [];
function addDim(el, parent, draw) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'bp-dim');
  svg.setAttribute('aria-hidden', 'true');
  parent.append(svg);
  dims.push({ el, svg, draw });
}
function measure() {
  if (!isOn()) return;
  for (const { el, svg, draw } of dims) {
    const at = svg.getBoundingClientRect(); // a zero-size box in the parent's corner
    svg.innerHTML = draw(at);
  }
}
function buildDims() {
  if (dims.length) return;
  const under = el => at => { const t = textBox(el), y = el.getBoundingClientRect().bottom - at.top; return dimH(t.left - at.left, t.right - at.left, y + 13, y + 5, `${Math.round(t.width)} px`); };
  const name = document.querySelector('h1.name'), email = document.querySelector('.email');
  addDim(name, name.parentElement, under(name));
  addDim(email, email.parentElement, under(email));
  for (const win of document.querySelectorAll('.panel .win')) addDim(win, win.closest('.panel-shot'), at => {
    const r = win.getBoundingClientRect(), x = r.left - at.left, y = r.top - at.top;
    return dimH(x, x + r.width, y - 14, y - 3, `${Math.round(r.width)} px`) + dimV(y, y + r.height, x + r.width + 14, x + r.width + 3, `${Math.round(r.height)} px`);
  });
  const ro = new ResizeObserver(measure);
  for (const d of dims) ro.observe(d.el);
}

// ---- the button
const button = document.createElement('button');
button.type = 'button';
button.className = 'look';
function apply(on) {
  if (on) { root.dataset.look = 'blueprint'; buildDims(); } else delete root.dataset.look;
  if (theme) theme.content = on ? '#10305f' : '#06080d';
  button.textContent = on ? 'chrome' : 'blueprint';
  button.setAttribute('aria-label', on ? 'switch to the chrome look' : 'switch to the blueprint look');
  if (view) view.setAttribute('aria-label', view.getAttribute('aria-label').replace(...(on ? ['a chrome skull', 'a drawing of a skull from above, the front and the side,'] : ['a drawing of a skull from above, the front and the side,', 'a chrome skull'])));
  showDrawing();
  measure();
}

let busy = false;
button.addEventListener('click', async () => {
  if (busy) return;
  busy = true;
  const on = !isOn();
  if (on) await loadDrawing();
  if (reduceQuery.matches || !document.startViewTransition) apply(on);
  else {
    // The new sheet is drawn down over the page; going back, it is pulled up again (see the CSS).
    root.dataset.turning = on ? 'down' : 'up';
    const t = document.startViewTransition(() => apply(on));
    t.ready.catch(() => {}); // skipped, for example in a hidden tab: the look has still changed
    await t.finished.catch(() => {});
    delete root.dataset.turning;
  }
  busy = false;
});
for (const t of ['pointerenter', 'focus']) button.addEventListener(t, loadDrawing); // a head start on the click
button.textContent = 'blueprint';
button.setAttribute('aria-label', 'switch to the blueprint look');
document.querySelector('.site-header .nav').before(button);

// The chrome handles' reset button gives focus to a handle that is hidden here, so pass it on.
document.addEventListener('click', e => {
  if (isOn() && e.target.closest('.skull-reset')) drawing?.handle.focus({ preventScroll: true });
});
