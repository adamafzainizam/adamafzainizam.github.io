// Braille skull renderer. Scene, materials, render targets and the SkullApi; no DOM events (other than
// webglcontextlost on its own canvas), no timers, no RAF loop. hero.js drives it.
//
// Per frame: the skull is lit in greyscale into a small offscreen target, then a full-screen pass turns
// that into 2x4 braille cells. While the lens is on, a chrome render of the skull is drawn only inside
// the lens box and blended in under a soft circle.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EXPRESSIONS, DEFAULT_EXPRESSION } from './expressions.js';
import { BROW, LUM_VERTEX, LUM_FRAGMENT, COMPOSITE_VERTEX, DOTS_FRAGMENT, COMPOSITE_FRAGMENT } from './skull-shaders.js';

// Tunables. Lengths are CSS px.
export const SKULL_TUNING = {
  cell: [8, 14],          // braille cell (keep within 6x11 .. 10x18)
  pitch: 3,               // dot pitch inside a cell; the gap between cells is cell - pitch
  dotMin: 0.6,            // dot radius at the light threshold
  dotMax: 1.1,            // dot radius at full light
  threshLo: 0.07,         // light below which a cell is empty
  threshHi: 0.46,         // light at which all 8 dots of a cell are on
  gain: 1.2,
  gamma: 1.35,            // tone curve on the light, > 1 = more contrast
  ao: 0.85,               // depth-difference occlusion (sockets, mouth gap)
  edge: 0.045,            // depth step that draws an outline (fraction of the head's diameter)
  rimLight: 0.55,         // light on the near side of an edge
  fangLight: 1.0,         // fangs never drop below this
  teeth: 0.55,            // ordinary teeth are dimmed so the fangs stand out
  dotLo: [157, 182, 230], // the page field's dot colour
  dotHi: [244, 247, 255], // near white
  lumScale: 0.5,          // offscreen light target size relative to CSS size
  smallScale: 0.8,        // cell, pitch and dots shrink by this under 600 px canvas width (8x14 -> 6.4x11.2)
  lensRadius: 120,        // 90 under 600 px canvas width
  lensRadiusSmall: 90,
  lensSoft: 36,
  ring: 0.55,             // brightness of the braille reticle around the lens
  chromeRoughness: 0.14,
  pulseHalfLife: 120,     // ms
  fov: 24,
  fill: 1.32,             // bounding sphere diameter / min(canvas width, height); the largest that never clips at
                          // yaw -0.9..0.3, pitch +-0.3 on the 1440x900, 1920x1080 and 390x844 stages (with lift)
  lift: 0.1,              // camera aim below the pivot, in head radii: moves the skull up into the empty top margin
  jawRest: 0.24,
};

const T = SKULL_TUNING;

// Points the stage 3a handles hang on, as [object, local point] so they follow the jaw, the fang scale and the
// head turn. Chin: lowest Mandible vertex within 5 mm of the midline. Crown: highest Skull vertex. Hinge: the
// Mandible origin (on the condyle axis). Fangs: gum = origin, tip = the vertex lowest (upper fangs) or highest
// (lower fangs) in the fang's own space, i.e. the point of the fang.
// Pivot at the skull's bbox centre: shift the children, keep Head at the origin (and unrotated).
export function centreHead(head) {
  head.position.set(0, 0, 0);
  head.rotation.set(0, 0, 0);
  head.rotation.order = 'YXZ';
  head.updateMatrixWorld(true);
  const centre = new THREE.Box3().setFromObject(head).getCenter(new THREE.Vector3());
  for (const c of head.children) c.position.sub(centre);
  head.updateMatrixWorld(true);
}

// Frames a head of bounding radius `radius` in a w x h CSS px view (T.fill of the shorter side, lifted by T.lift).
// Returns the camera distance.
export function aimCamera(camera, radius, w, h) {
  const rPx = T.fill * Math.min(w, h) / 2;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(T.fov / 2));
  const d = radius * (h / 2) / (rPx * tanHalf);
  camera.aspect = w / h;
  camera.near = Math.max(0.001, d - radius * 1.5);
  camera.far = d + radius * 1.5;
  camera.position.set(0, -T.lift * radius, d);
  camera.lookAt(0, -T.lift * radius, 0);
  camera.updateProjectionMatrix();
  return d;
}

export function findAnchors(head) {
  head.updateMatrixWorld(true);
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  const pick = (obj, better) => {
    const pos = obj.geometry.attributes.position;
    let best = null, bestScore = Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const s = better(v, w.copy(v).applyMatrix4(obj.matrixWorld));
      if (s < bestScore) { bestScore = s; best = v.clone(); }
    }
    return best;
  };
  const jaw = head.getObjectByName('Mandible'), skull = head.getObjectByName('Skull');
  const out = {
    chin: [jaw, pick(jaw, (_, wp) => (Math.abs(wp.x) < 0.005 ? wp.y : Infinity))],
    crown: [skull, pick(skull, (_, wp) => -wp.y)],
    hinge: [jaw, new THREE.Vector3()],
    centre: [head, new THREE.Vector3()],
    fangs: {},
  };
  for (const [key, name] of [['upperL', 'Fang_UL'], ['upperR', 'Fang_UR'], ['lowerL', 'Fang_LL'], ['lowerR', 'Fang_LR']]) {
    const obj = head.getObjectByName(name);
    if (!obj) continue;
    const upper = key.startsWith('upper');
    out.fangs[key] = { obj, gum: new THREE.Vector3(), tip: pick(obj, lp => (upper ? lp.y : -lp.y)) };
  }
  return out;
}
const LUM_CLEAR = new THREE.Color().setRGB(0, 0, 2, THREE.LinearSRGBColorSpace);
const srgb = rgb => new THREE.Vector3(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);

export async function mountSkull(canvas, { modelUrl = '/assets/models/skull.glb', onContextLost } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
  try {
    return await build(renderer, canvas, modelUrl, onContextLost);
  } catch (err) {
    renderer.dispose();
    throw err;
  }
}

async function build(renderer, canvas, modelUrl, onContextLost) {
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(modelUrl);
  const root = gltf.scene;
  root.getObjectByName('Skin')?.removeFromParent();
  let head = root.getObjectByName('Head');
  if (!head) { // older GLBs without the Head empty
    head = new THREE.Group();
    head.name = 'Head';
    for (const c of [...root.children]) head.add(c);
    root.add(head);
  }
  const jaw = head.getObjectByName('Mandible');
  if (!jaw) throw new Error('model has no Mandible');
  const fangs = {
    upperL: head.getObjectByName('Fang_UL') ?? null,
    upperR: head.getObjectByName('Fang_UR') ?? null,
    lowerL: head.getObjectByName('Fang_LL') ?? null,
    lowerR: head.getObjectByName('Fang_LR') ?? null,
  };

  centreHead(head);
  root.updateMatrixWorld(true);

  // Tight bounding sphere about the pivot (jaw at rest), and an AO reference from the baked vertex colours.
  jaw.rotation.x = T.jawRest;
  root.updateMatrixWorld(true);
  const meshes = [];
  let radius = 0;
  const aoSamples = [];
  const v = new THREE.Vector3();
  head.traverse(o => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) {
    const pos = m.geometry.attributes.position, col = m.geometry.attributes.color;
    for (let i = 0; i < pos.count; i++) {
      radius = Math.max(radius, v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).length());
      if (col && i % 7 === 0) aoSamples.push(0.2126 * col.getX(i) + 0.7152 * col.getY(i) + 0.0722 * col.getZ(i));
    }
  }
  aoSamples.sort((a, b) => a - b);
  const anchorPts = findAnchors(head); // at the jaw rest pose, after centring (local points don't care)
  const aoRef = aoSamples.length ? Math.max(aoSamples[Math.floor(aoSamples.length * 0.92)], 0.05) : 1;

  // Materials.
  const lumUniforms = {
    uKeyDir: { value: new THREE.Vector3(-0.32, 0.6, 0.73).normalize() },
    uFillDir: { value: new THREE.Vector3(0.75, -0.35, 0.3).normalize() },
    uAoRef: { value: aoRef },
    uDepthNear: { value: 0 },
    uDepthFar: { value: 1 },
  };
  const browUniforms = { uBrowL: { value: new THREE.Vector3() }, uBrowR: { value: new THREE.Vector3() } };
  const setBrow = mm => { browUniforms.uBrowL.value.fromArray(mm, 0); browUniforms.uBrowR.value.fromArray(mm, 3); };
  setBrow(EXPRESSIONS[DEFAULT_EXPRESSION].brow);
  const lumMats = new Map();
  const lumFor = (hasAo, boost, part, brow) => {
    const key = `${hasAo}|${boost}|${part}|${brow}`;
    if (!lumMats.has(key)) {
      lumMats.set(key, new THREE.ShaderMaterial({
        uniforms: { ...lumUniforms, ...browUniforms, uBoost: { value: boost }, uPart: { value: part } },
        vertexShader: LUM_VERTEX,
        fragmentShader: LUM_FRAGMENT,
        defines: { ...(hasAo && { HAS_AO: '' }), ...(brow && { HAS_BROW: '' }) },
        vertexColors: hasAo,
        side: THREE.DoubleSide,
      }));
    }
    return lumMats.get(key);
  };
  const originals = [];
  for (const m of meshes) {
    originals.push(m.material);
    const isFang = m.name.startsWith('Fang_'), isTeeth = m.name.startsWith('Teeth_');
    m.material = lumFor(!!m.geometry.attributes.color, isFang ? 1.5 : isTeeth ? 1.2 : 1.0, isFang ? 1 : isTeeth ? 0.5 : 0, m.name === 'Skull');
    m.frustumCulled = false;
  }
  for (const mat of originals) mat.dispose();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = makeEnvScene();
  const envRT = pmrem.fromScene(envScene, 0.02);
  envScene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  pmrem.dispose();
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6ecf7, metalness: 1, roughness: T.chromeRoughness, envMap: envRT.texture, side: THREE.DoubleSide,
  });
  // The skull's chrome needs the brow too, so the chrome pass swaps materials per mesh (no scene.overrideMaterial).
  const chromeBrowMat = chromeMat.clone();
  chromeBrowMat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, browUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${BROW}`)
      .replace('#include <beginnormal_vertex>', 'vec3 browPos = position, objectNormal = normal;\napplyBrow(browPos, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = browPos;');
  };
  const swaps = meshes.map(m => [m, m.material, m.name === 'Skull' ? chromeBrowMat : chromeMat]);

  const scene = new THREE.Scene();
  scene.add(root);
  const camera = new THREE.PerspectiveCamera(T.fov, 1, 0.01, 100);

  // Uniforms shared by the dot pass and the composite (same objects, so one update covers both).
  const grid = {
    uSize: { value: new THREE.Vector2(1, 1) },
    uScale: { value: 1 },
    uCell: { value: new THREE.Vector2(...T.cell) },
    uPitch: { value: T.pitch },
    uGrid: { value: new THREE.Vector2(1, 1) },
    uDotMin: { value: T.dotMin },
  };
  const dotsMat = new THREE.ShaderMaterial({
    uniforms: {
      ...grid,
      tLum: { value: null },
      uDotMax: { value: T.dotMax },
      uThreshLo: { value: T.threshLo },
      uThreshHi: { value: T.threshHi },
      uGain: { value: T.gain },
      uPulse: { value: 0 },
      uGamma: { value: T.gamma },
      uAo: { value: T.ao },
      uEdge: { value: T.edge },
      uRimLight: { value: T.rimLight },
      uFangLight: { value: T.fangLight },
      uTeeth: { value: T.teeth },
    },
    vertexShader: COMPOSITE_VERTEX,
    fragmentShader: DOTS_FRAGMENT,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const composite = new THREE.ShaderMaterial({
    uniforms: {
      ...grid,
      tDots: { value: null },
      tChrome: { value: null },
      uChromeBox: { value: new THREE.Vector3(0, 0, 1) },
      uDotLo: { value: srgb(T.dotLo) },
      uDotHi: { value: srgb(T.dotHi) },
      uLens: { value: new THREE.Vector3() },
      uLensRadius: { value: T.lensRadius },
      uLensSoft: { value: T.lensSoft },
      uRing: { value: T.ring },
      uPremultiply: { value: 1 },
    },
    vertexShader: COMPOSITE_VERTEX,
    fragmentShader: COMPOSITE_FRAGMENT,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), composite);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const lumTarget = (w, h) => new THREE.WebGLRenderTarget(Math.max(1, Math.ceil(w * T.lumScale)), Math.max(1, Math.ceil(h * T.lumScale)), {
    type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
  });
  const chromeTarget = (w, h) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
    type: THREE.HalfFloatType, samples: 4, depthBuffer: true,
  });

  let cssW = canvas.clientWidth || canvas.width || 300;
  let cssH = canvas.clientHeight || canvas.height || 375;
  let lumRT = lumTarget(cssW, cssH);
  let chromeRT = null; // allocated on first lens use
  const dotsRT = new THREE.WebGLRenderTarget(1, 1, { // one texel per braille dot
    type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
  });
  const lens = new THREE.Vector3();
  let pulseAmt = 0, pulseAt = 0;

  const pulseNow = now => pulseAmt * Math.pow(0.5, (now - pulseAt) / T.pulseHalfLife);

  function frame(w, h) {
    const d = aimCamera(camera, radius, w, h);
    lumUniforms.uDepthNear.value = d - radius;
    lumUniforms.uDepthFar.value = d + radius;
  }

  // Draws one frame into `target` (null = canvas). w, h: layout CSS px; scale: device px per CSS px.
  function draw({ target, lumT, chromeT, w, h, scale, lensV, premultiply }) {
    frame(w, h);
    const small = w < 600;
    const lensR = small ? T.lensRadiusSmall : T.lensRadius;
    const g = small ? T.smallScale : 1;

    renderer.setRenderTarget(lumT);
    renderer.setClearColor(LUM_CLEAR, 0); // background depth = 2, beyond any skull surface
    renderer.clear();
    renderer.setClearColor(0x000000, 0);
    renderer.render(scene, camera);

    const chromeOn = lensV.z > 0.001 && chromeT;
    let cx = 0, cy = 0, cs = 1;
    if (chromeOn) {
      // The chrome target only covers the lens box: the camera renders that window of the full view.
      cs = Math.ceil(2 * (lensR + T.lensSoft) * scale) + 4;
      cx = Math.round(lensV.x * scale - cs / 2);
      cy = Math.round(lensV.y * scale - cs / 2); // from the top
      chromeT.setSize(cs, cs);
      camera.setViewOffset(Math.round(w * scale), Math.round(h * scale), cx, cy, cs, cs);
      renderer.setRenderTarget(chromeT);
      renderer.clear();
      for (const [m, , chrome] of swaps) m.material = chrome;
      renderer.render(scene, camera);
      for (const [m, lum] of swaps) m.material = lum;
      camera.clearViewOffset();
      renderer.setRenderTarget(null);
    }

    const cw = T.cell[0] * g, ch = T.cell[1] * g;
    const gw = Math.ceil(w / cw) * 2, gh = Math.ceil(h / ch) * 4;
    dotsRT.setSize(gw, gh);
    grid.uSize.value.set(w, h);
    grid.uScale.value = scale;
    grid.uCell.value.set(cw, ch);
    grid.uPitch.value = T.pitch * g;
    grid.uGrid.value.set(gw, gh);
    grid.uDotMin.value = T.dotMin * g;
    const du = dotsMat.uniforms;
    du.tLum.value = lumT.texture;
    du.uDotMax.value = T.dotMax * g;
    du.uPulse.value = Math.min(1, pulseNow(performance.now()));
    quad.material = dotsMat;
    renderer.setRenderTarget(dotsRT);
    renderer.render(quadScene, quadCam);

    const u = composite.uniforms;
    u.tDots.value = dotsRT.texture;
    u.tChrome.value = chromeOn ? chromeT.texture : null;
    u.uChromeBox.value.set(cx, cy, cs);
    u.uLens.value.set(lensV.x, lensV.y, chromeOn ? lensV.z : 0);
    u.uLensRadius.value = lensR;
    u.uPremultiply.value = premultiply ? 1 : 0;
    quad.material = composite;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
    renderer.setRenderTarget(null);
  }

  function resize(width, height) {
    cssW = Math.max(1, width);
    cssH = Math.max(1, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(cssW, cssH, false);
    lumRT.setSize(Math.ceil(cssW * T.lumScale), Math.ceil(cssH * T.lumScale));
  }

  function render() {
    renderer.info.reset();
    if (lens.z > 0.001 && !chromeRT) chromeRT = chromeTarget(1, 1); // sized to the lens box in draw()
    draw({ target: null, lumT: lumRT, chromeT: chromeRT, w: cssW, h: cssH, scale: renderer.getPixelRatio(), lensV: lens, premultiply: true });
  }

  async function toImage({ width, height, chrome = false } = {}) {
    const pr = renderer.getPixelRatio();
    width = Math.max(1, Math.round(width ?? cssW * pr));
    height = Math.max(1, Math.round(height ?? cssH * pr));
    const k = Math.min(width / cssW, height / cssH);
    const w = width / k, h = height / k;
    const lumT = lumTarget(w, h);
    const chromeT = chrome && lens.z > 0.001 ? chromeTarget(1, 1) : null;
    const out = new THREE.WebGLRenderTarget(width, height, { type: THREE.UnsignedByteType, depthBuffer: false });
    const buf = new Uint8Array(width * height * 4);
    try {
      draw({ target: out, lumT, chromeT, w, h, scale: k, lensV: chrome ? lens : new THREE.Vector3(), premultiply: false });
      renderer.readRenderTargetPixels(out, 0, 0, width, height, buf);
    } finally {
      lumT.dispose(); chromeT?.dispose(); out.dispose();
    }
    const img = new ImageData(width, height), row = width * 4;
    for (let y = 0; y < height; y++) img.data.set(buf.subarray((height - 1 - y) * row, (height - y) * row), y * row);
    if (typeof OffscreenCanvas !== 'undefined') {
      const oc = new OffscreenCanvas(width, height);
      oc.getContext('2d').putImageData(img, 0, 0);
      return oc.convertToBlob({ type: 'image/png' });
    }
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    c.getContext('2d').putImageData(img, 0, 0);
    return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/png'));
  }

  // Screen positions (CSS px in the canvas) of the handle anchors, for the current pose and size.
  const proj = new THREE.Vector3();
  const toScreen = ([obj, p]) => {
    proj.copy(p);
    obj.localToWorld(proj).project(camera);
    return { x: (proj.x + 1) / 2 * cssW, y: (1 - proj.y) / 2 * cssH };
  };
  function anchors() {
    frame(cssW, cssH);
    root.updateMatrixWorld(true);
    const out = { w: cssW, h: cssH };
    for (const k of ['centre', 'crown', 'chin', 'hinge']) out[k] = toScreen(anchorPts[k]);
    out.fangs = {};
    for (const [k, f] of Object.entries(anchorPts.fangs)) out.fangs[k] = { gum: toScreen([f.obj, f.gum]), tip: toScreen([f.obj, f.tip]) };
    return out;
  }
  // Straight-line gumline-to-tip distance in mm; scaling stretches the fang along its own Y.
  const fangMm = (key, s) => {
    const t = anchorPts.fangs[key]?.tip;
    return t ? Math.hypot(t.x, t.y * s, t.z) * 1000 : 0;
  };
  const fangBaseMm = key => fangMm(key, 1);

  const lost = e => { onContextLost?.(e); };
  canvas.addEventListener('webglcontextlost', lost);

  resize(cssW, cssH);

  return {
    renderer, head, jaw, fangs,
    jawRest: T.jawRest,
    anchors,
    fangBaseMm,
    fangLength(key) { return fangMm(key, fangs[key]?.scale.y ?? 1); },
    fangScale(key) { return fangs[key]?.scale.y ?? 1; },
    setFangScale(key, s) { if (fangs[key]) fangs[key].scale.y = s; },
    setBrow, // six amounts in mm, see expressions.js
    setRotation(yaw, pitch) { head.rotation.y = yaw; head.rotation.x = pitch; },
    setLens(x, y, strength) { lens.set(x, y, Math.min(1, Math.max(0, strength))); },
    pulse(amount) {
      const now = performance.now();
      pulseAmt = Math.min(1, Math.max(pulseNow(now), amount));
      pulseAt = now;
    },
    resize,
    render,
    toImage,
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      for (const m of meshes) m.geometry.dispose();
      for (const mat of lumMats.values()) mat.dispose();
      chromeMat.dispose(); chromeBrowMat.dispose(); envRT.dispose(); composite.dispose(); dotsMat.dispose(); dotsRT.dispose(); quad.geometry.dispose();
      lumRT.dispose(); chromeRT?.dispose();
      renderer.dispose();
    },
  };
}

// Studio for the chrome reflections: a dark room, white softboxes, a horizon band and one red panel.
function makeEnvScene() {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.018, 0.022, 0.038), side: THREE.BackSide }));
  s.add(room);
  const panel = (w, h, rgb, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    s.add(m);
    return m;
  };
  panel(10, 3, [6, 6.4, 7], [0, 7, 2]);           // top softbox
  panel(1.1, 9, [5, 5.6, 7], [-7, 0.5, 3]);        // tall strip, screen left
  panel(0.7, 7, [2.2, 2.6, 3.4], [6, 1, -4]);      // back rim strip
  const red = new THREE.Color(0xff3d5a).multiplyScalar(9);
  panel(3.2, 5.5, [red.r, red.g, red.b], [6, -1.2, 4.5]); // the accent
  panel(2.4, 1.2, [red.r * 0.6, red.g * 0.6, red.b * 0.6], [-3.5, -5.5, 5]); // low bounce
  const band = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 0.35, 64, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.8, 2.3), side: THREE.BackSide }));
  band.position.y = 0.6;
  s.add(band);
  return s;
}
