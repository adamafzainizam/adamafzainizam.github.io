// Stage 7: draws the skull as three line views (plan, front, right side) on the skull's own canvas.
// Loaded the first time blueprint mode needs it. Each view is rendered straight on, normals and depth, and a
// full-screen pass inks the outline, the steps in depth and the sharp creases. It only redraws when something changed.

import * as THREE from 'three';
import { BROW, SCREEN_VERTEX } from './skull-shaders.js';
import { JAW, clamp, jawReadout, stepJaw } from './handle-math.js';
import { PAD, layoutViews, sheetLines, turnBetween } from './blueprint-math.js';

const DEG = 180 / Math.PI;
const surface = (brow, uniforms, lift = 0) => new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms, blending: THREE.NoBlending,
  vertexShader: `${brow ? BROW : ''}
    varying vec3 vN; varying float vZ;
    void main() {
      vec3 p = position, n = normal;
      ${brow ? 'applyBrow(p, n);' : ''}
      vec4 m = modelViewMatrix * vec4(p, 1.0);
      vN = normalMatrix * n; vZ = (m.z + 1.0) * 1000.0 + ${lift.toFixed(1)};
      gl_Position = projectionMatrix * m;
    }`,
  // depth in mm around the skull's middle; 1000 is added where there is bone, so empty paper reads as 0
  fragmentShader: `
    varying vec3 vN; varying float vZ;
    void main() { vec3 n = normalize(vN); gl_FragColor = vec4(n.z < 0.0 ? -n : n, vZ + 1000.0); }`,
});

const INK = `
  uniform sampler2D tSurface; uniform vec2 uTexel; uniform float uReach; uniform vec3 uInk;
  varying vec2 vUv;
  float lineAt(vec2 at) {
    vec2 dx = vec2(uTexel.x * uReach, 0.0), dy = vec2(0.0, uTexel.y * uReach);
    vec4 c = texture2D(tSurface, at), l = texture2D(tSurface, at - dx), r = texture2D(tSurface, at + dx), d = texture2D(tSurface, at - dy), u = texture2D(tSurface, at + dy);
    vec4 bone = step(500.0, vec4(l.a, r.a, d.a, u.a));
    float here = step(500.0, c.a), n = dot(bone, vec4(1.0));
    if (here < 0.5 ? n > 0.5 : n < 3.5) return 1.0;
    if (here < 0.5) return 0.0;
    float stepped = max(abs(l.a + r.a - 2.0 * c.a), abs(d.a + u.a - 2.0 * c.a));
    float crease = 1.0 - min(dot(l.rgb, r.rgb), dot(d.rgb, u.rgb));
    return max(clamp((stepped - 1.8) / 2.2, 0.0, 1.0), min(0.75, clamp((crease - 0.22) / 0.5, 0.0, 1.0)));
  }
  void main() {
    float a = 0.0;
    for (int j = 0; j < SS; j++) for (int i = 0; i < SS; i++) a += lineAt(vUv + (vec2(float(i), float(j)) - float(SS - 1) * 0.5) * uTexel);
    a /= float(SS * SS);
    gl_FragColor = vec4(uInk * a, a);
  }`;

// api: the SkullApi. view: .skull-view. Returns { on(), off() }.
export function mountDrawing({ api, view }) {
  const { scene, meshes, browUniforms, anchorPts } = api.parts, { renderer, head, jaw } = api;
  const skullMat = surface(true, browUniforms), plainMat = surface(false, {}), fangMat = surface(false, {}, 9); // lifted, so their edges get drawn
  const fangs = new Set(Object.values(api.fangs));
  const matFor = m => (m.name === 'Skull' ? skullMat : fangs.has(m) || fangs.has(m.parent) ? fangMat : plainMat);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 3);
  const inks = new Map(); // one per supersampling amount
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false;
  quadScene.add(quad);
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });

  // The head faces straight ahead for the drawing, whatever it is doing in chrome.
  function straight(fn) {
    const { x, y, z } = head.rotation;
    head.rotation.set(0, 0, 0);
    head.updateMatrixWorld(true);
    try { return fn(); } finally { head.rotation.set(x, y, z); head.updateMatrixWorld(true); }
  }

  // Overall size with the jaw at rest, and the few chin points that are ever the lowest while it opens.
  const was = jaw.rotation.x, v = new THREE.Vector3(), lowest = [];
  const lowY = () => { jaw.updateMatrixWorld(true); return Math.min(...lowest.map(p => v.copy(p).applyMatrix4(jaw.matrixWorld).y)); };
  let box, restLow, drop;
  straight(() => {
    const pos = jaw.geometry.attributes.position;
    for (let rx = JAW.min; rx <= JAW.max + 0.001; rx += 0.05) {
      jaw.rotation.x = rx;
      jaw.updateMatrixWorld(true);
      let best = 0, y = Infinity;
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(jaw.matrixWorld); if (v.y < y) { y = v.y; best = i; } }
      lowest.push(new THREE.Vector3().fromBufferAttribute(pos, best));
    }
    drop = -lowY(); // still wide open here
    jaw.rotation.x = JAW.rest;
    restLow = lowY();
    drop = (drop + restLow) * 1000;
    box = new THREE.Box3().setFromObject(head, true);
    jaw.rotation.x = was;
  });
  const size = box.getSize(new THREE.Vector3()).multiplyScalar(1000), mid = box.getCenter(new THREE.Vector3());

  // ---- the sheet: lines and sizes over the canvas, and one handle, on the chin of the side view
  const sheet = document.createElement('div');
  sheet.className = 'bp-sheet';
  sheet.innerHTML = `<svg class="bp-lines" aria-hidden="true"></svg>
    <div class="skull-handle" role="slider" tabindex="0" aria-label="jaw" aria-orientation="vertical" aria-valuemin="${Math.round((JAW.min - JAW.rest) * DEG)}" aria-valuemax="${Math.round((JAW.max - JAW.rest) * DEG)}"></div>
    <span class="skull-callout" aria-hidden="true"></span>`;
  view.after(sheet);
  const [svg, handle, callout] = sheet.children;

  let drawn = '', L = null, chin = null, hinge = null;
  function render() {
    const canvas = renderer.domElement, pr = renderer.getPixelRatio(), w = canvas.width / pr, h = canvas.height / pr;
    const key = [canvas.width, canvas.height, jaw.rotation.x, ...browUniforms.uBrowL.value, ...browUniforms.uBrowR.value, ...Object.keys(api.fangs).map(k => api.fangScale(k))].join();
    if (key === drawn) return;
    drawn = key;
    L = layoutViews(w, h, size, drop);
    straight(() => {
      ink(w, h, pr);
      const fall = (restLow - lowY()) * 1000;
      svg.innerHTML = sheetLines(L, size, fall);
      const at = (obj, p) => { obj.localToWorld(v.copy(p)); return { x: L.side.x + (box.max.z - v.z) * 1000 * L.s, y: L.side.y + (box.max.y - v.y) * 1000 * L.s }; };
      chin = at(...anchorPts.chin); hinge = at(...anchorPts.hinge);
    });
    handle.style.transform = `translate(${(chin.x - 22).toFixed(1)}px, ${(chin.y - 22).toFixed(1)}px)`;
    callout.style.transform = `translate(${(chin.x + 18).toFixed(1)}px, ${(chin.y - 12).toFixed(1)}px) translateY(-50%)`;
    callout.textContent = jawReadout(jaw.rotation.x);
    handle.setAttribute('aria-valuenow', Math.round((jaw.rotation.x - JAW.rest) * DEG));
    handle.setAttribute('aria-valuetext', jawReadout(jaw.rotation.x));
    sheet.toggleAttribute('data-posed', Math.abs(jaw.rotation.x - JAW.rest) > 1e-4);
    // the reset button (from handles.js) goes in the empty corner, under the mitre line
    view.parentElement.style.setProperty('--bp-reset', `${(L.side.x + L.side.w).toFixed(0)}px ${(L.plan.y + L.plan.h).toFixed(0)}px`);
  }

  function ink(w, h, pr) {
    const SS = pr > 1 ? 2 : 3, W = renderer.domElement.width * SS, H = renderer.domElement.height * SS, k = pr * SS;
    if (target.width !== W || target.height !== H) target.setSize(W, H);
    const kept = meshes.map(m => m.material);
    for (const m of meshes) m.material = matFor(m);
    target.viewport.set(0, 0, W, H);
    target.scissorTest = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    const shots = [ // where, how much it sees, from which way, which way is up
      [L.front, size.x, size.y, [0, 0, 1], [0, 1, 0]],
      [L.side, size.z, size.y, [1, 0, 0], [0, 1, 0]],
      [L.plan, size.x, size.z, [0, 1, 0], [0, 0, -1]],
    ];
    for (const [r, vw, vh, from, up] of shots) {
      const below = r === L.plan ? PAD : PAD + drop; // the open jaw is drawn below the view's own box
      camera.left = -(vw / 2 + PAD) / 1000; camera.right = -camera.left;
      camera.top = (vh / 2 + PAD) / 1000; camera.bottom = -(vh / 2 + below) / 1000;
      camera.up.set(...up);
      camera.position.copy(mid).add(v.set(...from));
      camera.lookAt(mid);
      camera.updateProjectionMatrix();
      target.viewport.set((r.x - PAD * L.s) * k, (h - r.y - r.h - below * L.s) * k, (vw + 2 * PAD) * L.s * k, (vh + PAD + below) * L.s * k);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    }
    meshes.forEach((m, i) => { m.material = kept[i]; });
    if (!inks.has(SS)) inks.set(SS, new THREE.ShaderMaterial({
      defines: { SS }, vertexShader: SCREEN_VERTEX, fragmentShader: INK, blending: THREE.NoBlending, depthTest: false, depthWrite: false,
      uniforms: { tSurface: { value: target.texture }, uTexel: { value: new THREE.Vector2() }, uReach: { value: 1 }, uInk: { value: new THREE.Color().setRGB(0.945, 0.96, 0.99) } },
    }));
    quad.material = inks.get(SS);
    quad.material.uniforms.uTexel.value.set(1 / W, 1 / H);
    quad.material.uniforms.uReach.value = Math.max(1, Math.round(0.66 * k)); // about 1.3 CSS px of line
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(quadScene, quadCam);
  }

  // ---- the jaw handle: same limits and steps as the chrome one. Seen from the side the chin can follow the pointer exactly,
  // by its angle around the hinge.
  const angle = e => { const r = view.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - hinge.y, e.clientX - r.left - hinge.x); };
  let drag = null;
  handle.addEventListener('pointerdown', e => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.stopPropagation();
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.focus({ preventScroll: true });
    handle.classList.add('is-active');
    drag = { id: e.pointerId, at: angle(e), rx: jaw.rotation.x };
  });
  handle.addEventListener('pointermove', e => {
    if (e.pointerId !== drag?.id) return;
    const at = angle(e);
    drag.rx -= turnBetween(drag.at, at); // not clamped, so the chin meets the pointer again on the way back
    drag.at = at;
    jaw.rotation.x = clamp(drag.rx, JAW.min, JAW.max);
    api.redraw();
  });
  const letGo = e => { if (e.pointerId === drag?.id) { drag = null; handle.classList.remove('is-active'); } };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(t, letGo);
  handle.addEventListener('keydown', e => {
    const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (e.key === 'Home') jaw.rotation.x = JAW.rest;
    else if (dir) jaw.rotation.x = stepJaw(jaw.rotation.x, dir);
    else return;
    e.preventDefault();
    api.redraw();
  });

  return {
    handle,
    on() { drawn = ''; api.setDrawing(render); api.render(); },
    off() { api.setDrawing(null); api.render(); target.setSize(1, 1); },
    dispose() { sheet.remove(); target.dispose(); quad.geometry.dispose(); for (const m of [skullMat, plainMat, fangMat, ...inks.values()]) m.dispose(); },
  };
}
