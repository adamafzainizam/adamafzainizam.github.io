// Where the stage 3a handles and callouts land, on the real model at desktop and phone sizes and at the extreme
// poses. Handles must be 44 px apart and inside the view; callouts must not cover each other, a handle or the
// reset button. Run: node --test tools/check/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./three-resolve.mjs', import.meta.url);
globalThis.self ??= globalThis;
const THREE = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
const { findAnchors, centreHead, aimCamera, SKULL_TUNING } = await import('../../assets/js/skull.js');
const { layoutHandles, HIT, CALLOUT, RESET, JAW, HEAD, FANG } = await import('../../assets/js/handle-math.js');

const buf = readFileSync(new URL('../../assets/models/skull.glb', import.meta.url));
await MeshoptDecoder.ready;
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
const head = gltf.scene.getObjectByName('Head');
centreHead(head);
const jaw = head.getObjectByName('Mandible');
jaw.rotation.x = SKULL_TUNING.jawRest;
head.updateMatrixWorld(true);
let radius = 0;
const v = new THREE.Vector3();
head.traverse(o => {
  if (!o.isMesh) return;
  const pos = o.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) radius = Math.max(radius, v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).length());
});
const pts = findAnchors(head);
const fangObjs = Object.fromEntries(Object.entries(pts.fangs).map(([k, f]) => [k, f.obj]));
const camera = new THREE.PerspectiveCamera(SKULL_TUNING.fov, 1, 0.01, 100);

function screen({ w, h, yaw, pitch, jawX, scale }) {
  aimCamera(camera, radius, w, h);
  head.rotation.set(pitch, yaw, 0);
  jaw.rotation.x = jawX;
  for (const o of Object.values(fangObjs)) o.scale.y = scale;
  head.updateMatrixWorld(true);
  const p = ([obj, lp]) => { const q = obj.localToWorld(lp.clone()).project(camera); return { x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * h }; };
  const a = { centre: p(pts.centre), crown: p(pts.crown), chin: p(pts.chin), hinge: p(pts.hinge), fangs: {} };
  for (const [k, f] of Object.entries(pts.fangs)) a.fangs[k] = { gum: p([f.obj, f.gum]), tip: p([f.obj, f.tip]) };
  return a;
}
const boxOf = c => (c.side > 0 ? { l: c.x, r: c.x + CALLOUT.w, t: c.y - CALLOUT.h / 2, b: c.y + CALLOUT.h / 2 }
  : c.side < 0 ? { l: c.x - CALLOUT.w, r: c.x, t: c.y - CALLOUT.h / 2, b: c.y + CALLOUT.h / 2 }
  : { l: c.x - CALLOUT.w / 2, r: c.x + CALLOUT.w / 2, t: c.y - CALLOUT.h / 2, b: c.y + CALLOUT.h / 2 });
const hitBox = p => ({ l: p.x - HIT / 2, r: p.x + HIT / 2, t: p.y - HIT / 2, b: p.y + HIT / 2 });
const meet = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const resetBox = { l: 0, r: RESET.w, t: 0, b: RESET.h };

const sizes = { desktop: [520, 750], laptop: [460, 570], phone: [358, 448] };
const poses = [];
for (const yaw of [HEAD.min, HEAD.base, 0, HEAD.max])
  for (const jawX of [JAW.min, JAW.rest, JAW.max])
    for (const scale of [FANG.min, 1, FANG.max])
      for (const pitch of [-0.22, 0.08, 0.22]) poses.push({ yaw, pitch, jawX, scale });

for (const [name, [w, h]] of Object.entries(sizes)) {
  test(`layout at ${name} ${w}x${h}`, () => {
    const bad = [];
    for (const pose of poses) {
      const L = layoutHandles(screen({ w, h, ...pose }), w, h);
      const ids = Object.keys(L), tag = `${JSON.stringify(pose)}`;
      assert.equal(ids.length, 6);
      for (const id of ids) {
        const { handle } = L[id], cb = boxOf(L[id].callout);
        if (handle.x < HIT / 2 || handle.x > w - HIT / 2 || handle.y < HIT / 2 || handle.y > h - HIT / 2) bad.push(`${id} handle outside ${tag}`);
        if (cb.l < 0 || cb.r > w || cb.t < 0 || cb.b > h) bad.push(`${id} callout outside ${tag}`);
        if (meet(cb, resetBox) || meet(hitBox(handle), resetBox)) bad.push(`${id} under reset ${tag}`);
        for (const other of ids) {
          if (other === id) continue;
          if (other > id && Math.hypot(handle.x - L[other].handle.x, handle.y - L[other].handle.y) < HIT) bad.push(`${id}/${other} handles close ${tag}`);
          if (other > id && meet(cb, boxOf(L[other].callout))) bad.push(`${id}/${other} callouts overlap ${tag}`);
          if (meet(cb, hitBox(L[other].handle))) bad.push(`${id} callout on ${other} handle ${tag}`);
        }
      }
    }
    assert.deepEqual(bad.slice(0, 8), [], `${bad.length} problems`);
  });
}

test('jaw rest matches the renderer', () => assert.equal(JAW.rest, SKULL_TUNING.jawRest));
