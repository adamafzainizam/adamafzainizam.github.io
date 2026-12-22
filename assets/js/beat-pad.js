// Stage 4: the beat pad, a four-sound, sixteen-step drum machine with chrome pads.
// Every pad is a real toggle button in a CSS grid; the 3D pads are drawn exactly behind the buttons. Without WebGL the buttons show flat.
// It sits below the footer, for whoever keeps scrolling. Loads when it is nearly on screen, and stays silent until play is pressed.

import { BPM, PADS, TRACKS, defaultPattern, emptyPattern, changeBpm, neighbour, padId } from './beat-math.js';
import { makeSequencer } from './beat-audio.js';

const section = document.getElementById('beat');
const view = section?.querySelector('.beat-view');
const control = Object.fromEntries([...section?.querySelectorAll('[data-beat-key]') ?? []].map(b => [b.dataset.beatKey, b]));
const bpmText = section?.querySelector('.beat-bpm');
const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');

// ---- state and the buttons
let pattern = defaultPattern(), bpm = BPM.start;
let cleared = null; // the beat before a clear, kept until the next edit so it can come back
const seq = makeSequencer({ pattern: () => pattern, bpm: () => bpm });
const buttons = {};
let pad3d = null; // the 3D side, once it is up
const isOn = p => pattern[p.track][p.step];

function sync() {
  for (const p of PADS) buttons[p.id].setAttribute('aria-pressed', String(isOn(p)));
  control.play.textContent = seq.playing ? 'stop' : 'play';
  control.clear.textContent = cleared ? 'undo' : 'clear';
  // aria-disabled, not disabled, so the button keeps the keyboard's focus at the limit
  control.slower.setAttribute('aria-disabled', String(bpm <= BPM.min));
  control.faster.setAttribute('aria-disabled', String(bpm >= BPM.max));
  bpmText.textContent = `${bpm} bpm`;
  pad3d?.wake();
}
function set(p, on) {
  if (isOn(p) === on) return;
  pattern[p.track][p.step] = on;
  cleared = null;
  if (on) seq.preview(p.track);
  sync();
}
function clear() {
  if (cleared) { pattern = cleared; cleared = null; }
  else if (PADS.some(isOn)) { cleared = pattern; pattern = emptyPattern(); }
  sync();
}
// A mouse sets the pad as it goes down and paints the same on every pad it is dragged over. A finger or pen toggles
// on release, because it may be starting a scroll. Keys and screen readers arrive as a plain click.
let paint = null, byPointer = false;
addEventListener('pointerup', () => { paint = null; pad3d?.press(null); setTimeout(() => { byPointer = false; }); });
addEventListener('pointercancel', () => { paint = null; byPointer = false; pad3d?.press(null); });
function stop() { seq.stop(); showStep(-1, []); sync(); }
function play() {
  if (seq.playing) { stop(); return; }
  seq.play().then(sync, () => { seq.stop(); sync(); });
  sync();
  follow();
}

// ---- following the clock: lights the pads when a step is heard
let followRaf = 0;
function showStep(step, hits) {
  pad3d?.playhead(step, hits);
  for (const p of PADS) buttons[p.id].toggleAttribute('data-now', p.step === step);
}
function follow() {
  cancelAnimationFrame(followRaf);
  const run = () => {
    if (!seq.playing) return;
    followRaf = requestAnimationFrame(run);
    for (const { step, hits } of seq.heard()) showStep(step, hits);
  };
  run();
}

// One grid: a name and four beats per row. Small screens put the second half of the bar under the first (see the CSS).
function buildButtons() {
  let current = PADS[0].id; // one tab stop; arrows move between pads
  TRACKS.forEach((track, r) => {
    const row = document.createElement('div');
    row.className = 'beat-row';
    row.style.setProperty('--r', r + 1);
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', track);
    for (let half = 0; half < 2; half++) {
      const name = document.createElement('span');
      name.className = 'beat-name';
      name.dataset.half = half;
      name.textContent = track;
      name.setAttribute('aria-hidden', 'true');
      row.append(name);
      for (let beat = half * 2; beat < half * 2 + 2; beat++) {
        const four = document.createElement('div');
        four.className = 'beat-four';
        four.dataset.half = half;
        four.style.setProperty('--b', beat);
        for (const p of PADS.filter(q => q.track === track && q.step >> 2 === beat)) four.append(button(p));
        row.append(four);
      }
    }
    view.append(row);
  });
  function button(p) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'beat-key';
    b.dataset.key = p.id;
    b.setAttribute('aria-label', `${p.track}, step ${p.step + 1}`);
    b.tabIndex = p.id === current ? 0 : -1;
    b.addEventListener('pointerdown', e => {
      if (e.button) return;
      pad3d?.press(p.id);
      if (e.pointerType !== 'mouse') return;
      byPointer = true;
      paint = !isOn(p);
      set(p, paint);
    });
    b.addEventListener('click', e => { if (!byPointer || e.detail === 0) set(p, !isOn(p)); });
    b.addEventListener('focus', () => { buttons[current].tabIndex = -1; current = p.id; b.tabIndex = 0; });
    b.addEventListener('keydown', e => {
      if (!/^Arrow/.test(e.key)) return;
      e.preventDefault();
      buttons[neighbour(p.id, e.key)].focus();
    });
    b.addEventListener('pointerenter', e => {
      if (e.pointerType === 'touch') return;
      pad3d?.point(p.id, true);
      if (!(e.buttons & 1)) paint = null; // let go somewhere we were not told about
      if (paint !== null) { pad3d?.press(p.id); set(p, paint); }
    });
    b.addEventListener('pointerleave', () => pad3d?.point(p.id, false));
    buttons[p.id] = b;
    return b;
  }
  control.play.addEventListener('click', play);
  control.slower.addEventListener('click', () => { bpm = changeBpm(bpm, -1); sync(); });
  control.faster.addEventListener('click', () => { bpm = changeBpm(bpm, 1); sync(); });
  control.clear.addEventListener('click', clear);
  sync();
}

// ---- the 3D pads
const canRun = () => {
  if (navigator.connection?.saveData) return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
};

async function buildPads() {
  const THREE = await import('three');
  const { studioEnv } = await import('./studio.js');
  const canvas = document.createElement('canvas');
  canvas.className = 'beat-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const envRT = studioEnv(renderer);
  const scene = new THREE.Scene();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 1.5;
  const FOV = 12, camera = new THREE.PerspectiveCamera(FOV, 1, 1, 10000);

  // A square-cornered plate, w x h, standing on z = 0: straight sides, a cut edge, and a face domed just enough to bend reflections.
  function plate(w, h) {
    const pos = [], idx = [], D = Math.min(w, h) * 0.2, cut = Math.min(w, h) * 0.075, dome = Math.min(w, h) * 0.06, N = 12;
    const quad = (a, b, c, d) => { const i = pos.length / 3; pos.push(...a, ...b, ...c, ...d); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
    const ring = (x, y, z) => [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
    const rings = [ring(w / 2, h / 2, 0), ring(w / 2, h / 2, D - cut), ring(w / 2 - cut, h / 2 - cut, D)];
    for (let k = 0; k < 2; k++) for (let i = 0; i < 4; i++) quad(rings[k][i], rings[k][(i + 1) % 4], rings[k + 1][(i + 1) % 4], rings[k + 1][i]);
    const at = pos.length / 3;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const u = i / N * 2 - 1, v = j / N * 2 - 1;
      pos.push(u * (w / 2 - cut), v * (h / 2 - cut), D + dome * (1 - u * u) * (1 - v * v));
      if (i < N && j < N) { const a = at + j * (N + 1) + i; idx.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  const CHROME = new THREE.Color(0xf4f7fd), STEEL = new THREE.Color(0x262f45), RED = new THREE.Color(0xff1f3d);
  const pads = PADS.map(p => {
    const mat = new THREE.MeshStandardMaterial({ color: STEEL, metalness: 1, roughness: 0.3, emissive: STEEL, emissiveIntensity: 0 });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    scene.add(mesh);
    return { ...p, mesh, mat, up: isOn(p) ? 1 : 0, v: 0, shine: isOn(p) ? 1 : 0, lit: 0, glow: 0, over: false, held: false };
  });
  const byId = Object.fromEntries(pads.map(p => [p.id, p]));
  let geometry = null;

  // One unit is one CSS pixel on the plane the pads stand on, so each pad is placed from its own button.
  function resize() {
    const c = canvas.getBoundingClientRect(), first = buttons[PADS[0].id].getBoundingClientRect();
    if (!c.width || !first.width) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(c.width, c.height, false);
    camera.aspect = c.width / c.height;
    camera.position.z = c.height / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    camera.updateProjectionMatrix();
    geometry?.dispose();
    geometry = plate(first.width, first.height);
    for (const p of pads) {
      const b = buttons[p.id].getBoundingClientRect();
      p.mesh.geometry = geometry;
      // Hand-set, not stamped: a degree or two of tilt per pad, so no two carry the same reflection.
      const n = p.row * 16 + p.step, x = b.left + b.width / 2 - c.left - c.width / 2;
      p.mesh.rotation.set(0.035 * Math.sin(n * 2.7 + 1), 0.05 * x / c.width + 0.035 * Math.sin(n * 4.3), 0);
      p.mesh.position.set(b.left + b.width / 2 - c.left - c.width / 2, c.top + c.height / 2 - b.top - b.height / 2, 0);
    }
    wake();
  }

  // Frames are only drawn while something moves. The cursor turns the light, never the pads, so nothing leaves its button.
  let raf = 0, last = 0, now = -1, onScreen = true, dead = false, lx = 0, ly = 0, tx = 0, ty = 0;
  function wake() { if (!raf && onScreen && !dead) { last = 0; raf = requestAnimationFrame(frame); } }
  function frame(time) {
    const dt = Math.min((time - (last || time - 16)) / 1000, 1 / 30), still = reduceQuery.matches, ease = still ? 1 : 1 - Math.exp(-dt * 16);
    last = time;
    let moving = false;
    const follow = still ? 1 : 1 - Math.exp(-dt * 7);
    lx += (tx - lx) * follow; ly += (ty - ly) * follow;
    if (Math.abs(tx - lx) + Math.abs(ty - ly) > 0.002) moving = true;
    scene.environmentRotation.set(0.84 + ly * 0.1, 0.02 + lx * 0.12, 0);
    for (const p of pads) {
      const on = isOn(p), here = p.step === now, up = p.held ? -0.3 : on ? 1 : p.over ? 0.35 : 0;
      if (still) { p.up = up; p.v = 0; }
      else {
        p.v += (520 * (up - p.up) - 40 * p.v) * dt;
        p.up += p.v * dt;
        if (Math.abs(up - p.up) > 0.002 || Math.abs(p.v) > 0.02) moving = true;
      }
      const glow = here ? 1 : p.over ? 0.8 : 0;
      p.shine += ((on ? 1 : 0) - p.shine) * ease;
      p.glow += (glow - p.glow) * ease;
      p.lit = here && on ? 1 : p.lit * Math.exp(-dt * 7);
      if (Math.abs((on ? 1 : 0) - p.shine) + Math.abs(glow - p.glow) > 0.004 || p.lit > 0.01) moving = true;
      if (p.lit < 0.01) p.lit = 0;
      p.mat.color.copy(STEEL).lerp(CHROME, p.shine).lerp(RED, p.lit);
      p.mat.roughness = 0.34 - 0.2 * p.shine;
      p.mat.emissive.copy(STEEL).lerp(RED, p.lit);
      p.mat.emissiveIntensity = p.lit ? p.lit * 0.18 : p.glow * (1 - p.shine) * 1.1;
      p.mesh.scale.z = Math.max(0.1, 0.35 + 0.65 * p.up);
    }
    renderer.render(scene, camera);
    raf = moving && onScreen && !dead ? requestAnimationFrame(frame) : 0;
  }

  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || !onScreen || reduceQuery.matches) return;
    tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1;
    wake();
  }, { passive: true });

  const ro = new ResizeObserver(resize);
  canvas.addEventListener('webglcontextlost', () => { // back to the flat pads, still playable
    dead = true; pad3d = null; ro.disconnect(); canvas.remove();
    section.dataset.beat = 'flat';
    try { envRT.dispose(); renderer.dispose(); } catch { /* the context is already gone */ }
  });

  view.prepend(canvas);
  section.dataset.beat = 'live';
  ro.observe(view);
  resize();
  return {
    renderer, camera, pads, wake,
    press(id) { for (const p of pads) p.held = p.id === id; wake(); }, // sinks at once, springs back when let go
    point(id, over) { byId[id].over = over; wake(); },
    playhead(step, hits) {
      now = step;
      if (!reduceQuery.matches) for (const h of hits) byId[padId(h, step)].v = -6;
      wake();
    },
    visible(v) { onScreen = v; if (v) wake(); },
  };
}

// Out of sight, or in another tab, the music stops.
function watch() {
  document.addEventListener('visibilitychange', () => { if (document.hidden && seq.playing) stop(); });
  if (!('IntersectionObserver' in window)) return;
  new IntersectionObserver(entries => {
    const seen = entries.at(-1).isIntersecting;
    pad3d?.visible(seen);
    if (!seen && seq.playing) stop();
  }).observe(view.parentElement); // the controls too: play can be pressed before the pads are on screen
}

async function start() {
  if (!section || !view) return;
  buildButtons();
  watch();
  if (document.readyState !== 'complete') await new Promise(r => addEventListener('load', r, { once: true }));
  if ('IntersectionObserver' in window) {
    await new Promise(r => { const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); r(); } }, { rootMargin: '400px' }); io.observe(view); });
  }
  if (!canRun()) { section.dataset.beat = 'flat'; return; }
  try { pad3d = await buildPads(); } catch (e) { console.warn('beat pad: flat version', e); section.dataset.beat = 'flat'; }
}
start();

// For the checks in tools/check.
export const beatPad = { seq, get pad() { return pad3d; }, get pattern() { return pattern; }, get bpm() { return bpm; } };
