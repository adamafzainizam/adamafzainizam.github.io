// Skull hero behaviour: lazy load, follow, idle sway, touch turn, chrome lens, fallback to the still.
// All the drawing lives in skull.js; this file owns the DOM events and the frame loop.
// Stage 3a: handles.js (loaded once the skull is live) can hold the head at a yaw; while held, the follow,
// idle sway and touch turning stop until reset.
// Stage 3b: the expression picker sets a target brow; the frame loop springs to it.

import { EXPRESSIONS, DEFAULT_EXPRESSION, springFace, mountExpressions } from './expressions.js';

const root = document.documentElement;
const stage = document.getElementById('skull-stage');
const view = stage && stage.querySelector('.skull-view');
const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
const coarseQuery = matchMedia('(pointer: coarse)');

const BASE_YAW = -0.3;    // handle-math.js HEAD.base and HEAD.range repeat BASE_YAW and TOUCH_RANGE
const REST_YAW = -0.3;    // reduced-motion pose
const REST_PITCH = 0.08;  // chin slightly down: the brow overhangs the sockets
const IDLE_AFTER = 2500;
const SLEEP_AFTER = 15000;  // phones stop the idle sway after this, to save battery
const TOUCH_RANGE = 1;      // radians either side of the base pose, so a drag never shows the back
const STIFFNESS = 70;
const DAMPING = 10;
const clamp = (v) => Math.max(-1, Math.min(1, v));

let done;
export const skullReady = new Promise((resolve) => { done = resolve; });

function canRun() {
  if (navigator.connection && navigator.connection.saveData) return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2'); // three needs WebGL2
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch { return false; }
}

// Wait until the page has loaded, the browser is idle and the stage is nearly on screen.
async function whenWanted() {
  if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
  await new Promise((r) => ('requestIdleCallback' in window ? requestIdleCallback(r, { timeout: 1500 }) : setTimeout(r, 200)));
  if (!('IntersectionObserver' in window)) return;
  await new Promise((r) => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); r(); } }, { rootMargin: '300px' });
    io.observe(stage);
  });
}

async function start() {
  if (!stage || !view) return done(null);
  root.dataset.skull = 'loading';
  await whenWanted();
  if (!canRun()) { root.dataset.skull = 'still'; return done(null); }

  const canvas = document.createElement('canvas');
  canvas.className = 'skull-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const stillLabel = view.getAttribute('aria-label'); // the still is always the default face
  let api, lost = false, handles = null;
  const fallBack = () => {
    lost = true;
    handles?.destroy();
    handles = null;
    canvas.remove();
    root.dataset.skull = 'still';
    view.setAttribute('aria-label', stillLabel);
    try { api?.dispose(); } catch { /* the context is already gone */ }
  };
  try {
    const { mountSkull } = await import('/assets/js/skull.js');
    view.appendChild(canvas);
    api = await mountSkull(canvas, { onContextLost: () => { fallBack(); stop(); } });
  } catch {
    fallBack();
    return done(null);
  }

  let reduced = reduceQuery.matches;
  let yaw = reduced ? REST_YAW : BASE_YAW, pitch = reduced ? REST_PITCH : 0;
  let vYaw = 0, vPitch = 0, tYaw = yaw, tPitch = pitch;
  let lensX = 0, lensY = 0, lens = 0, lensTarget = 0; // lensX/Y are viewport coordinates
  let wokeAt = performance.now(), asleep = false;
  let lastInput = -Infinity, last = 0, raf = 0, onScreen = true, queued = false;
  let touch = null;
  let held = null;    // a yaw from the head-turn handle, or null to follow the cursor
  const brow = [...EXPRESSIONS[DEFAULT_EXPRESSION].brow], vBrow = brow.map(() => 0);
  let tBrow = EXPRESSIONS[DEFAULT_EXPRESSION].brow;
  let grabbed = false; // a handle is being dragged: the head stops following meanwhile

  function size() {
    const r = view.getBoundingClientRect();
    if (r.width && r.height) api.resize(r.width, r.height);
  }
  function draw() {
    api.setRotation(yaw, pitch);
    api.setBrow(brow);
    // Measured at draw time, so the lens stays under a still cursor while the page scrolls.
    const r = lens ? view.getBoundingClientRect() : null;
    api.setLens(r ? lensX - r.left : 0, r ? lensY - r.top : 0, lens);
    api.render();
    handles?.update();
  }
  // Reduced motion: no loop, one frame per change.
  function drawOnce() {
    if (queued || lost) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; if (!lost) { lens = lensTarget; draw(); } });
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const idle = !touch && !grabbed && now - lastInput > IDLE_AFTER;
    if (idle && !lensTarget) {
      if (coarseQuery.matches && now - Math.max(lastInput, wokeAt) > SLEEP_AFTER) { asleep = true; return stop(); }
      if (last && now - last < 31) return; // the slow sway only needs 30 fps
    }
    const dt = Math.min((now - (last || now)) / 1000, 1 / 30);
    last = now;
    if (held !== null) {
      tYaw = held;
      tPitch = REST_PITCH;
    } else if (idle) {
      const t = now / 1000;
      tYaw = BASE_YAW + 0.28 * Math.sin(0.45 * t);
      tPitch = 0.06 * Math.sin(0.31 * t);
    }
    vYaw += (STIFFNESS * (tYaw - yaw) - DAMPING * vYaw) * dt;
    vPitch += (STIFFNESS * (tPitch - pitch) - DAMPING * vPitch) * dt;
    yaw += vYaw * dt;
    pitch += vPitch * dt;
    springFace(brow, vBrow, tBrow, dt);
    lens += (lensTarget - lens) * (1 - Math.exp(-13 * dt));
    if (lens < 0.005 && !lensTarget) lens = 0;
    draw();
  }
  function snapBrow() { for (let i = 0; i < brow.length; i++) { brow[i] = tBrow[i]; vBrow[i] = 0; } }
  function stop() { cancelAnimationFrame(raf); raf = 0; last = 0; }
  function sync() {
    if (lost) return stop();
    const run = !reduced && !asleep && onScreen && document.visibilityState === 'visible';
    if (run && !raf) raf = requestAnimationFrame(frame);
    if (!run) stop();
  }
  function placeLens(e) {
    lensX = e.clientX;
    lensY = e.clientY;
    lensTarget = 1;
  }
  function wake() {
    wokeAt = performance.now();
    if (asleep) { asleep = false; sync(); }
  }
  stage.addEventListener('pointerdown', wake, { passive: true });
  addEventListener('scroll', () => {
    if (reduced && lensTarget) drawOnce();
  }, { passive: true });

  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || reduced) return;
    wake();
    if (held !== null || grabbed) return;
    const r = stage.getBoundingClientRect();
    tYaw = BASE_YAW + 0.6 * clamp((e.clientX - (r.left + r.width / 2)) / (innerWidth / 2));
    tPitch = 0.22 * clamp((e.clientY - (r.top + r.height / 2)) / (innerHeight / 2));
    lastInput = performance.now();
  }, { passive: true });

  // The lens follows a mouse anywhere over the view, handles included (they sit on top of it, in the stage).
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const r = view.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) placeLens(e);
    else lensTarget = 0;
    if (reduced) drawOnce();
  }, { passive: true });
  stage.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'touch') return;
    lensTarget = 0;
    if (reduced) drawOnce();
  });

  // Touch: a mostly horizontal drag turns the skull; anything else is left to the page scroll.
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || held !== null || e.target.closest('.skull-foot')) return; // not from the picker
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, turning: false };
  }, { passive: true });
  stage.addEventListener('pointermove', (e) => {
    if (!touch || e.pointerId !== touch.id) return;
    const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
    if (!touch.turning) {
      if (Math.hypot(dx, dy) <= 8) return;
      if (Math.abs(dx) <= Math.abs(dy)) { touch = null; return; }
      touch.turning = true;
    }
    placeLens(e);
    if (reduced) drawOnce();
    else tYaw = BASE_YAW + Math.max(-TOUCH_RANGE, Math.min(TOUCH_RANGE, touch.yaw + 0.006 * dx - BASE_YAW));
    lastInput = performance.now();
  }, { passive: true });
  const release = (e) => {
    if (e.pointerType !== 'touch') return;
    touch = null;
    lensTarget = 0;
    lastInput = performance.now();
    if (reduced) drawOnce();
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  new ResizeObserver(() => { if (!lost) { size(); draw(); } }).observe(view);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) wake(); sync(); }).observe(stage);
  }
  document.addEventListener('visibilitychange', sync);
  reduceQuery.addEventListener('change', () => {
    reduced = reduceQuery.matches;
    if (reduced) { yaw = tYaw = held ?? REST_YAW; pitch = tPitch = REST_PITCH; vYaw = vPitch = 0; snapBrow(); drawOnce(); }
    sync();
  });

  size();
  draw();
  if (lost) return done(null);
  root.dataset.skull = 'live';
  sync();

  // What the handles may change about the head, and how they ask for a frame.
  const pose = {
    hold(y) {
      held = y;
      if (reduced) { yaw = tYaw = y; pitch = tPitch = REST_PITCH; vYaw = vPitch = 0; }
    },
    release() {
      held = null;
      if (reduced) { yaw = tYaw = REST_YAW; pitch = tPitch = REST_PITCH; vYaw = vPitch = 0; }
    },
    yaw: () => held ?? yaw,
    held: () => held,
    grab(on) { grabbed = on; },
    redraw() {
      lastInput = performance.now();
      wake();
      if (!raf) drawOnce(); // reduced motion, or the loop is paused
    },
  };
  const picker = stage.querySelector('.skull-faces');
  if (picker) pose.resetFace = mountExpressions({ picker, view, setFace(to) { if (to === tBrow) return; tBrow = to; if (reduced) snapBrow(); pose.redraw(); } });
  import('/assets/js/handles.js')
    .then(({ mountHandles }) => { if (!lost) handles = mountHandles({ stage, view, api, pose }); })
    .catch(() => { /* no handles; the skull still works */ });
  done(api);
}

start();
