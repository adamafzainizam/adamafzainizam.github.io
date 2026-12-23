// Chrome skull renderer. Scene, materials, render targets and the SkullApi; no DOM events (other than
// webglcontextlost on its own canvas), no timers, no RAF loop. hero.js drives it.
//
// Per frame: the skull is drawn in chrome (reflections of a small made-up studio) into an antialiased HDR
// target, then a full-screen pass tone maps it onto the transparent canvas.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EXPRESSIONS, DEFAULT_EXPRESSION } from './expressions.js';
import { studioEnv } from './studio.js';
import { BROW, SCREEN_VERTEX, SCREEN_FRAGMENT } from './skull-shaders.js';

// Tunables.
export const SKULL_TUNING = {
  roughness: 0.14,
  exposure: 1.1,
  ao: 1.0,                // how much the baked occlusion darkens the metal (sockets, mouth), 0..1
  pulseGain: 0.8,         // extra exposure at the top of a pulse
  pulseHalfLife: 120,     // ms
  fov: 24,
  fill: 1.32,             // bounding sphere diameter / min(canvas width, height); the largest that never clips at
                          // yaw -0.9..0.3, pitch +-0.3 on the 1440x900, 1920x1080 and 390x844 stages (with lift)
  lift: 0.1,              // camera aim below the pivot, in head radii: moves the skull up into the empty top margin
  jawRest: 0.24,
};

// Detail steps, best first: hero.js moves down when frames are slow. pr caps device px per CSS px, samples is MSAA.
export const QUALITY = [{ pr: 2, samples: 4 }, { pr: 1, samples: 4 }, { pr: 1, samples: 0 }, { pr: 0.6, samples: 0 }];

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

  const browUniforms = { uBrowL: { value: new THREE.Vector3() }, uBrowR: { value: new THREE.Vector3() } };
  const setBrow = mm => { browUniforms.uBrowL.value.fromArray(mm, 0); browUniforms.uBrowR.value.fromArray(mm, 3); };
  setBrow(EXPRESSIONS[DEFAULT_EXPRESSION].brow);

  const envRT = studioEnv(renderer);
  // Chrome, with the brow moved on the skull and the baked occlusion on the parts that have it.
  const mats = new Map();
  const chromeFor = (ao, brow) => {
    const key = `${ao}|${brow}`;
    if (!mats.has(key)) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe6ecf7, metalness: 1, roughness: T.roughness, envMap: envRT.texture, vertexColors: ao, side: THREE.DoubleSide,
      });
      mat.defines = { ...mat.defines, ...(brow && { HAS_BROW: '' }) }; // also keeps the two programs apart
      mat.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, browUniforms, { uAoRef: { value: aoRef }, uAo: { value: T.ao } });
        if (brow) {
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${BROW}`)
            .replace('#include <beginnormal_vertex>', 'vec3 browPos = position, objectNormal = normal;\napplyBrow(browPos, objectNormal);')
            .replace('#include <begin_vertex>', 'vec3 transformed = browPos;');
        }
        if (ao) {
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uAoRef, uAo;')
            .replace('#include <color_fragment>', `
              float occ = clamp(dot(vColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / uAoRef, 0.0, 1.0);
              diffuseColor.rgb *= mix(1.0, occ * occ, uAo);`);
        }
      };
      mats.set(key, mat);
    }
    return mats.get(key);
  };
  const originals = new Set(meshes.map(m => m.material));
  for (const m of meshes) {
    m.material = chromeFor(!!m.geometry.attributes.color, m.name === 'Skull');
    m.frustumCulled = false;
  }
  for (const mat of originals) mat.dispose();

  const scene = new THREE.Scene();
  scene.add(root);
  const camera = new THREE.PerspectiveCamera(T.fov, 1, 0.01, 100);

  const screenMat = new THREE.ShaderMaterial({
    uniforms: { tChrome: { value: null }, uExposure: { value: T.exposure }, uPremultiply: { value: 1 } },
    vertexShader: SCREEN_VERTEX,
    fragmentShader: SCREEN_FRAGMENT,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), screenMat);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const chromeTarget = (w, h, samples) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), {
    type: THREE.HalfFloatType, samples, depthBuffer: true,
  });

  let cssW = canvas.clientWidth || canvas.width || 300;
  let cssH = canvas.clientHeight || canvas.height || 375;
  let quality = 0;
  let drawing = null; // stage 7: blueprint mode draws the skull its own way
  let chromeRT = chromeTarget(1, 1, QUALITY[0].samples); // sized by resize()
  let pulseAmt = 0, pulseAt = 0;

  const pulseNow = now => pulseAmt * Math.pow(0.5, (now - pulseAt) / T.pulseHalfLife);

  // Draws one w x h CSS px view into `target` (null = canvas), by way of the HDR target `chromeT`.
  function draw({ target, chromeT, w, h, premultiply }) {
    aimCamera(camera, radius, w, h);
    renderer.setRenderTarget(chromeT);
    renderer.clear();
    renderer.render(scene, camera);
    const u = screenMat.uniforms;
    u.tChrome.value = chromeT.texture;
    u.uExposure.value = T.exposure * (1 + T.pulseGain * Math.min(1, pulseNow(performance.now())));
    u.uPremultiply.value = premultiply ? 1 : 0;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
    renderer.setRenderTarget(null);
  }

  function resize(width, height) {
    cssW = Math.max(1, width);
    cssH = Math.max(1, height);
    // The drawing is only redrawn on a change, so it stays sharp where the moving skull had to give up detail.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, drawing ? Math.max(1.5, QUALITY[quality].pr) : QUALITY[quality].pr));
    renderer.setSize(cssW, cssH, false);
    const { width: pw, height: ph } = canvas;
    chromeRT.setSize(Math.max(1, pw), Math.max(1, ph));
  }

  function render() {
    renderer.info.reset();
    if (drawing) return drawing();
    draw({ target: null, chromeT: chromeRT, w: cssW, h: cssH, premultiply: true });
  }

  async function toImage({ width, height } = {}) {
    const pr = renderer.getPixelRatio();
    width = Math.max(1, Math.round(width ?? cssW * pr));
    height = Math.max(1, Math.round(height ?? cssH * pr));
    const k = Math.min(width / cssW, height / cssH);
    const w = width / k, h = height / k;
    const chromeT = chromeTarget(width, height, 4);
    const out = new THREE.WebGLRenderTarget(width, height, { type: THREE.UnsignedByteType, depthBuffer: false });
    const buf = new Uint8Array(width * height * 4);
    try {
      draw({ target: out, chromeT, w, h, premultiply: false });
      renderer.readRenderTargetPixels(out, 0, 0, width, height, buf);
    } finally {
      chromeT.dispose(); out.dispose();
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
    aimCamera(camera, radius, cssW, cssH);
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
    pulse(amount) {
      const now = performance.now();
      pulseAmt = Math.min(1, Math.max(pulseNow(now), amount));
      pulseAt = now;
    },
    resize,
    get quality() { return quality; },
    // One step down that makes a difference on this screen; false when there is nothing left to give.
    lowerQuality() {
      const dpr = window.devicePixelRatio || 1, was = QUALITY[quality];
      const next = QUALITY.findIndex((q, i) => i > quality && (q.samples < was.samples || Math.min(dpr, q.pr) < Math.min(dpr, was.pr)));
      if (next < 0) return false;
      quality = next;
      chromeRT.dispose();
      chromeRT = chromeTarget(1, 1, QUALITY[next].samples);
      resize(cssW, cssH);
      return true;
    },
    render,
    setDrawing(fn) { if (fn !== drawing) { drawing = fn; resize(cssW, cssH); } }, // clears the canvas: render() after it
    parts: { scene, meshes, browUniforms, anchorPts }, // for blueprint-skull.js
    toImage,
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      for (const m of meshes) m.geometry.dispose();
      for (const mat of mats.values()) mat.dispose();
      envRT.dispose(); screenMat.dispose(); quad.geometry.dispose(); chromeRT.dispose();
      renderer.dispose();
    },
  };
}
