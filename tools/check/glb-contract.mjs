// Contract check for assets/models/skull.glb.
// usage: node tools/check/glb-contract.mjs <glb> [--final]
// Prints one line per assertion; exit code 0 only if every assertion passes.
// three.js axes: Y up, face toward +Z, subject's left toward +X. Units: metres.
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

globalThis.self ??= globalThis;
const NM = '/home/adom/Documents/james-chin-portfolio/node_modules/three';
const THREE = await import(`${NM}/build/three.module.js`);
const { GLTFLoader } = await import(`${NM}/examples/jsm/loaders/GLTFLoader.js`);
const { MeshoptDecoder } = await import(`${NM}/examples/jsm/libs/meshopt_decoder.module.js`);

const here = dirname(fileURLToPath(import.meta.url));
const BASELINE = join(here, '..', 'blender', 'model-baseline.json');

// Final-look thresholds (pushed past the plan's 2x / 6 mm because those read too
// subtle as braille dots; see model-baseline.json "look").
const UPPER_RATIO = [2.8, 3.4];      // upper fang length / canineLenUpper
const LOWER_RATIO = [0.5, 0.7];      // lower fang length / upper fang length
const BROW_DROP_MIN = 7;             // mm, inner points down
const BROW_FWD_MIN = 3;              // mm, inner points forward
const BROW_LAT_MAX = 1;              // mm, lateral points move at most
const BROW_LR_MAX = 1;               // mm, |left drop - right drop|

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const final = args.includes('--final');
if (!file) { console.error('usage: node glb-contract.mjs <glb> [--final]'); process.exit(2); }

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
};
const mm = v => (v * 1000).toFixed(2) + 'mm';

const buf = readFileSync(file);
const size = statSync(file).size;
await MeshoptDecoder.ready;
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
const scene = gltf.scene;
scene.updateMatrixWorld(true);

// ---- size and triangles
check('file size <= 1.2 MB', size <= 1.2e6, `${(size / 1e6).toFixed(3)} MB`);
let tris = 0;
scene.traverse(o => {
  if (o.isMesh) {
    const g = o.geometry;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  }
});
check('triangles <= 95000', tris <= 95000, String(tris));

// ---- names and hierarchy
const want = {
  Head: null,
  Skull: 'Head', Teeth_Upper: 'Head', Fang_UL: 'Head', Fang_UR: 'Head', Mandible: 'Head',
  Teeth_Lower: 'Mandible', Fang_LL: 'Mandible', Fang_LR: 'Mandible',
};
const nodes = {};
const names = [];
scene.traverse(o => { if (o !== scene) { names.push(o.name); nodes[o.name] = o; } });
check('node names exactly the contract set',
  names.length === Object.keys(want).length && Object.keys(want).every(n => nodes[n]),
  names.sort().join(','));
for (const [n, p] of Object.entries(want)) {
  const o = nodes[n];
  const ok = o && (p === null ? o.parent === scene : o.parent?.name === p);
  check(`parent of ${n} is ${p ?? 'scene root'}`, !!ok, o ? `got ${o.parent === scene ? 'scene root' : o.parent?.name}` : 'missing');
}
check('Head is an empty at the origin', nodes.Head && !nodes.Head.isMesh && nodes.Head.position.length() < 1e-6);
check('no object named Skin', !names.includes('Skin'));
let morph = false;
scene.traverse(o => { if (o.isMesh && Object.keys(o.geometry.morphAttributes || {}).length) morph = true; });
check('no morph targets', !morph);
let tfOk = true, tfBad = [];
scene.traverse(o => {
  if (o === scene) return;
  const q = o.quaternion, s = o.scale;
  const okR = Math.abs(q.x) < 1e-6 && Math.abs(q.y) < 1e-6 && Math.abs(q.z) < 1e-6;
  const okS = Math.abs(s.x - 1) < 1e-6 && Math.abs(s.y - 1) < 1e-6 && Math.abs(s.z - 1) < 1e-6;
  if (!okR || !okS) { tfOk = false; tfBad.push(o.name); }
});
check('identity rotation and unit scale on every node', tfOk, tfBad.join(','));
const meshesOk = ['Skull', 'Teeth_Upper', 'Mandible', 'Teeth_Lower', 'Fang_UL', 'Fang_UR', 'Fang_LL', 'Fang_LR']
  .every(n => nodes[n]?.isMesh);
check('all eight parts are single meshes', meshesOk);
if (!meshesOk || !nodes.Head) { console.log(`\n${failed} FAILED`); process.exit(1); }

// ---- fang shape helpers (local geometry, origin at the gumline)
const pts = o => {
  const a = o.geometry.attributes.position, out = [];
  for (let i = 0; i < a.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(a, i));
  return out;
};
const bbox = o => { o.geometry.computeBoundingBox(); return o.geometry.boundingBox; };
const fang = {};
for (const n of ['Fang_UL', 'Fang_UR', 'Fang_LL', 'Fang_LR']) {
  const b = bbox(nodes[n]);
  const upper = n[5] === 'U';
  // the root may reach up to 3 mm past the gumline origin into the bone
  if (upper) check(`${n} hangs from its gumline origin`, b.max.y <= 0.003 && b.min.y < -0.004, `y ${mm(b.min.y)}..${mm(b.max.y)}`);
  else check(`${n} rises from its gumline origin`, b.min.y >= -0.003 && b.max.y > 0.004, `y ${mm(b.min.y)}..${mm(b.max.y)}`);
  fang[n] = { len: b.max.y - b.min.y, upper, b };
}

// ---- jaw pivot
{
  const md = nodes.Mandible;
  const P = pts(md);
  const world = () => { scene.updateMatrixWorld(true); return P.map(p => p.clone().applyMatrix4(md.matrixWorld)); };
  const w0 = world();
  let lo = 0; w0.forEach((p, i) => { if (p.y < w0[lo].y) lo = i; });
  md.rotation.x = 0.14;
  const w1 = world();
  md.rotation.x = 0; scene.updateMatrixWorld(true);
  const down = w0[lo].y - w1[lo].y;
  check('jaw 0.14 rad: lowest Mandible vertex moves down >= 5 mm', down >= 0.005, mm(down));
  // hinge: vertices within 10 mm of the local X axis (through the origin) barely move
  const near = P.map((p, i) => [Math.hypot(p.y, p.z), i]).filter(([d]) => d <= 0.010);
  const maxMove = Math.max(...near.map(([, i]) => w0[i].distanceTo(w1[i])));
  check('jaw hinge axis passes through the condyles (>= 20 Mandible vertices within 10 mm of it)', near.length >= 20, String(near.length));
  check('those hinge vertices move <= 1.5 mm', near.length > 0 && maxMove <= 0.0015, mm(maxMove));
}

// ---- brow measurement (mirrors brow_points() in tools/blender/site_skull.py)
function browPoints(mesh) {
  const g = mesh.geometry, pos = g.attributes.position, idx = g.index;
  const res = {};
  const ray = new THREE.Ray(), hit = new THREE.Vector3();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (const [key, x] of [['R_lat', -35], ['R_in', -12], ['L_in', 12], ['L_lat', 35]]) {
    const xm = x / 1000;
    const tri = [];
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
      const xa = pos.getX(a), xb = pos.getX(b), xc = pos.getX(c);
      if (Math.min(xa, xb, xc) <= xm && Math.max(xa, xb, xc) >= xm) tri.push([a, b, c]);
    }
    const hits = [];
    for (let k = 0; k <= 200; k++) {
      const y = 65 - k * 0.25;
      ray.origin.set(xm, y / 1000, 1.0); ray.direction.set(0, 0, -1);
      let best = -Infinity;
      for (const [a, b, c] of tri) {
        A.fromBufferAttribute(pos, a); B.fromBufferAttribute(pos, b); C.fromBufferAttribute(pos, c);
        if (ray.intersectTriangle(A, B, C, false, hit) && hit.z > best) best = hit.z;
      }
      if (best > -Infinity) hits.push([y, best * 1000]);
    }
    let fi = 0; hits.forEach((h, i) => { if (h[1] > hits[fi][1]) fi = i; });
    let j = fi;
    while (j + 1 < hits.length && hits[j + 1][1] > hits[fi][1] - 4.0) j++;
    const m = hits[j];
    res[key] = { y: m[0], z: m[1] };
  }
  return res;
}

// ---- final look
if (final) {
  const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
  const cu = base.canineLenUpper / 1000;
  for (const n of ['Fang_UL', 'Fang_UR']) {
    const r = fang[n].len / cu;
    check(`${n} length ${UPPER_RATIO[0]}x..${UPPER_RATIO[1]}x canineLenUpper (${base.canineLenUpper} mm)`,
      r >= UPPER_RATIO[0] && r <= UPPER_RATIO[1], `${mm(fang[n].len)} = ${r.toFixed(2)}x`);
  }
  const upMean = (fang.Fang_UL.len + fang.Fang_UR.len) / 2;
  for (const n of ['Fang_LL', 'Fang_LR']) {
    const r = fang[n].len / upMean;
    check(`${n} length ${LOWER_RATIO[0]}x..${LOWER_RATIO[1]}x the upper fangs`, r >= LOWER_RATIO[0] && r <= LOWER_RATIO[1], `${mm(fang[n].len)} = ${r.toFixed(2)}x`);
  }
  for (const n of ['Fang_UL', 'Fang_UR', 'Fang_LL', 'Fang_LR']) {
    const { len, upper, b } = fang[n];
    const P = pts(nodes[n]);
    // distance along the fang from its gum end
    const along = p => (upper ? b.max.y - p.y : p.y - b.min.y);
    const width = S => {
      const xs = S.map(p => p.x), zs = S.map(p => p.z);
      return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    };
    const rootS = P.filter(p => along(p) <= 0.1 * len), tipS = P.filter(p => along(p) >= 0.9 * len);
    const wr = width(rootS), wt = width(tipS);
    check(`${n} tip sharp: last 10% width <= 15% of first 10%`, wt <= 0.15 * wr, `${mm(wt)} vs ${mm(wr)} (${(100 * wt / wr).toFixed(1)}%)`);
    const tip = P.reduce((q, p) => (p.length() > q.length() ? p : q));
    const rc = rootS.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(rootS.length);
    const back = rc.z - tip.z;
    check(`${n} curved: tip 1..3 mm behind the root centroid`, back >= 0.001 && back <= 0.003, mm(back));
  }
  if (!base.brow) check('brow baseline present', false, 'model-baseline.json brow is null');
  else {
    const now = browPoints(nodes.Skull);
    const bf = base.brow.before, af = base.brow.after;
    const drop = k => bf[k].y - now[k].y, fwd = k => now[k].z - bf[k].z;
    for (const k of ['L_in', 'R_in']) {
      check(`brow ${k} lowered >= ${BROW_DROP_MIN} mm`, drop(k) >= BROW_DROP_MIN, `${drop(k).toFixed(2)}mm`);
      check(`brow ${k} forward >= ${BROW_FWD_MIN} mm`, fwd(k) >= BROW_FWD_MIN, `${fwd(k).toFixed(2)}mm`);
    }
    for (const k of ['L_lat', 'R_lat']) {
      const d = Math.hypot(drop(k), fwd(k));
      check(`brow ${k} moved <= ${BROW_LAT_MAX} mm`, d <= BROW_LAT_MAX, `${d.toFixed(2)}mm`);
    }
    const lr = Math.abs(drop('L_in') - drop('R_in'));
    check(`brow inner drops symmetric within ${BROW_LR_MAX} mm`, lr <= BROW_LR_MAX, `${lr.toFixed(2)}mm`);
    const agree = Object.keys(af).every(k => Math.abs(af[k].y - now[k].y) <= 0.5 && Math.abs(af[k].z - now[k].z) <= 0.5);
    check('GLB brow matches baseline "after" within 0.5 mm', agree,
      Object.keys(af).map(k => `${k} ${now[k].y.toFixed(1)}/${now[k].z.toFixed(1)}`).join(' '));
  }
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
