// Skull hero behaviour: lazy load, follow, idle sway, touch turn, chrome lens, fallback to the still.
// All the drawing lives in skull.js; this file owns the DOM events and the frame loop.

const root = document.documentElement;
const stage = document.getElementById('skull-stage');
const view = stage && stage.querySelector('.skull-view');
const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');

const BASE_YAW = -0.3;
const REST_YAW = -0.3;    // reduced-motion pose
const REST_PITCH = 0.08;  // chin slightly down: the brow overhangs the sockets
const IDLE_AFTER = 2500;
const STIFFNESS = 70;
const DAMPING = 10;
const clamp = (v) => Math.max(-1, Math.min(1, v));

let done;
export const skullReady = new Promise((resolve) => { done = resolve; });

function canRun() {
  if (navigator.connection && navigator.connection.saveData) return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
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
  if (!canRun()) { root.dataset.skull = 'still'; return done(null); }
  root.dataset.skull = 'loading';
  await whenWanted();

  const canvas = document.createElement('canvas');
  canvas.className = 'skull-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  let api, lost = false;
  const fallBack = () => {
    lost = true;
    canvas.remove();
    root.dataset.skull = 'still';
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
  let lensX = 0, lensY = 0, lens = 0, lensTarget = 0;
  let lastInput = -Infinity, last = 0, raf = 0, onScreen = true, queued = false;
  let touch = null;

  function size() {
    const r = view.getBoundingClientRect();
    if (r.width && r.height) api.resize(r.width, r.height);
  }
  function draw() {
    api.setRotation(yaw, pitch);
    api.setLens(lensX, lensY, lens);
    api.render();
  }
  // Reduced motion: no loop, one frame per change.
  function drawOnce() {
    if (queued || lost) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; if (!lost) { lens = lensTarget; draw(); } });
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - (last || now)) / 1000, 1 / 30);
    last = now;
    if (!touch && now - lastInput > IDLE_AFTER) {
      const t = now / 1000;
      tYaw = BASE_YAW + 0.28 * Math.sin(0.45 * t);
      tPitch = 0.06 * Math.sin(0.31 * t);
    }
    vYaw += (STIFFNESS * (tYaw - yaw) - DAMPING * vYaw) * dt;
    vPitch += (STIFFNESS * (tPitch - pitch) - DAMPING * vPitch) * dt;
    yaw += vYaw * dt;
    pitch += vPitch * dt;
    lens += (lensTarget - lens) * 0.2;
    if (lens < 0.005 && !lensTarget) lens = 0;
    draw();
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; last = 0; }
  function sync() {
    if (lost) return stop();
    const run = !reduced && onScreen && document.visibilityState === 'visible';
    if (run && !raf) raf = requestAnimationFrame(frame);
    if (!run) stop();
  }
  function placeLens(e) {
    const r = view.getBoundingClientRect();
    lensX = e.clientX - r.left;
    lensY = e.clientY - r.top;
    lensTarget = 1;
  }

  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || reduced) return;
    const r = stage.getBoundingClientRect();
    tYaw = BASE_YAW + 0.6 * clamp((e.clientX - (r.left + r.width / 2)) / (innerWidth / 2));
    tPitch = 0.22 * clamp((e.clientY - (r.top + r.height / 2)) / (innerHeight / 2));
    lastInput = performance.now();
  }, { passive: true });

  view.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    placeLens(e);
    if (reduced) drawOnce();
  }, { passive: true });
  view.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'touch') return;
    lensTarget = 0;
    if (reduced) drawOnce();
  });

  // Touch: a mostly horizontal drag turns the skull; anything else is left to the page scroll.
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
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
    else tYaw = touch.yaw + 0.006 * dx;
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
    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); }).observe(stage);
  }
  document.addEventListener('visibilitychange', sync);
  reduceQuery.addEventListener('change', () => {
    reduced = reduceQuery.matches;
    if (reduced) { yaw = tYaw = REST_YAW; pitch = tPitch = REST_PITCH; vYaw = vPitch = 0; drawOnce(); }
    sync();
  });

  size();
  draw();
  if (lost) return done(null);
  root.dataset.skull = 'live';
  sync();
  done(api);
}

start();
