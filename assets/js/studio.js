// The studio every chrome thing on the page reflects: a dark room, white softboxes, a horizon band and red strips.
import * as THREE from 'three';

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
  for (let k = 0; k < 5; k++) { // top softbox: strips that fade toward the front, so the forehead keeps its shape
    const f = [3.4, 2.2, 1.2, 0.55, 0.22][k];
    panel(9 - k, 1.1, [f * 0.92, f * 0.97, f * 1.08], [0, 7.4 - k * 0.35, 0.4 + k * 1.1]);
  }
  panel(1.1, 9, [4, 4.5, 5.6], [-7, 0.5, 3]);      // tall strip, screen left
  panel(0.35, 8, [2.4, 2.7, 3.4], [-4.6, 1, 6.5]); // thin strip nearer the front
  panel(0.7, 7, [2.2, 2.6, 3.4], [6, 1, -4]);      // back rim strip
  const red = new THREE.Color(0xff2438);
  const reds = (w, h, k, pos) => panel(w, h, [red.r * k, red.g * k, red.b * k], pos);
  reds(0.9, 5.5, 2.4, [6.4, -1.2, 3.2]);           // the accent: a bright core fading out to the front
  reds(0.9, 5.5, 1.1, [6.1, -1.2, 4.1]);
  reds(0.9, 5.5, 0.4, [5.7, -1.2, 5.0]);
  reds(2.4, 0.9, 1.6, [-3.5, -5.5, 5]);             // low bounce
  const band = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 0.35, 64, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.8, 2.3), side: THREE.BackSide }));
  band.position.y = 0.6;
  s.add(band);
  return s;
}

// Prefiltered for one renderer. Returns the render target; use .texture as an envMap and dispose it when done.
export function studioEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer), scene = makeEnvScene();
  const rt = pmrem.fromScene(scene, 0.02);
  scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  pmrem.dispose();
  return rt;
}
