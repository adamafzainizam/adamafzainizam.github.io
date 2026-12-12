// Anchor points the stage 3a handles hang on, found on the real model. Run: node --test tools/check/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./three-resolve.mjs', import.meta.url);
globalThis.self ??= globalThis;
const THREE = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
const { findAnchors } = await import('../../assets/js/skull.js');

const buf = readFileSync(new URL('../../assets/models/skull.glb', import.meta.url));
await MeshoptDecoder.ready;
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
const head = gltf.scene.getObjectByName('Head');
head.updateMatrixWorld(true);
const fangs = {
  upperL: head.getObjectByName('Fang_UL'), upperR: head.getObjectByName('Fang_UR'),
  lowerL: head.getObjectByName('Fang_LL'), lowerR: head.getObjectByName('Fang_LR'),
};
const a = findAnchors(head);
const world = ([obj, p]) => obj.localToWorld(p.clone());
const worldYs = obj => {
  const pos = obj.geometry.attributes.position, v = new THREE.Vector3(), ys = [];
  for (let i = 0; i < pos.count; i++) ys.push(v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld).y);
  return ys;
};

test('chin is the lowest point of the mandible, on the midline', () => {
  const c = world(a.chin), ys = worldYs(head.getObjectByName('Mandible'));
  assert.equal(a.chin[0].name, 'Mandible');
  assert.ok(c.y - Math.min(...ys) < 0.001, `chin ${c.y} vs lowest ${Math.min(...ys)}`);
  assert.ok(Math.abs(c.x) < 0.005, `chin x ${c.x}`);
});

test('crown is the top of the skull', () => {
  const c = world(a.crown), ys = worldYs(head.getObjectByName('Skull'));
  assert.ok(Math.abs(c.y - Math.max(...ys)) < 1e-6);
});

test('hinge is the mandible origin (the condyle axis)', () => {
  assert.equal(a.hinge[0].name, 'Mandible');
  assert.equal(a.hinge[1].length(), 0);
});

test('each fang tip is its extreme point away from the gumline', () => {
  for (const [key, fang] of Object.entries(fangs)) {
    const tip = a.fangs[key].tip, upper = key.startsWith('upper');
    assert.equal(a.fangs[key].obj, fang);
    const mm = Math.abs(tip.y) * 1000;
    assert.ok(upper ? tip.y < 0 : tip.y > 0, `${key} tip on the wrong side of the gumline`);
    assert.ok(upper ? mm > 15 && mm < 25 : mm > 7 && mm < 18, `${key} ${mm.toFixed(1)} mm`);
    const pos = fang.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) assert.ok(upper ? pos.getY(i) >= tip.y : pos.getY(i) <= tip.y);
  }
});
