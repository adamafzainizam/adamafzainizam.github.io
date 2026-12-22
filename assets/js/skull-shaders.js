// GLSL for the skull renderer (assets/js/skull.js): the brow (patched into the chrome material's vertex shader)
// and the full-screen pass that tone maps the chrome onto the canvas.

// Stage 3b: the brow, moved in the vertex shader so expressions can change it. The GLB's brow is neutral.
// Inner weights are the ones furrow_brow() in tools/blender/site_skull.py measures with; keep the two in step.
// BROW_Y: height of the inner brow margin, BROW_Z: front of the brow (mm, Skull's own space, Y up, face to +Z).
export const BROW_Y = 37.25;
export const BROW_Z = 96.34;

export const BROW = /* glsl */ `
  uniform vec3 uBrowL;      // subject's left (+X): inner drop, inner forward, outer drop, mm
  uniform vec3 uBrowR;

  float browEase(float e0, float e1, float x) {
    float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
    return t * t * t * (t * (6.0 * t - 15.0) + 10.0);
  }
  // How far a point (mm) moves.
  vec3 browMove(vec3 p) {
    float ax = abs(p.x), dy = p.y - BROW_Y;
    float mid = browEase(0.0, 10.0, ax);
    float inner = (1.0 - browEase(15.0, 31.0, ax)) * (0.4 + 0.6 * mid);
    float outer = browEase(18.0, 34.0, ax) * (1.0 - browEase(42.0, 58.0, ax));
    float high = dy < 0.0 ? browEase(-(16.0 + 10.0 * mid), -4.0, dy) : 1.0 - browEase(10.0, 38.0, dy);
    float front = browEase(BROW_Z - 40.0, BROW_Z - 12.0, p.z);
    vec3 amt = mix(uBrowR, uBrowL, browEase(-10.0, 10.0, p.x)); // the two sides meet softly on the midline
    return high * front * vec3(0.0, -(amt.x * inner + amt.z * outer), amt.y * inner);
  }
  void applyBrow(inout vec3 pos, inout vec3 nrm) {
    vec3 p = pos * 1000.0;
    if (p.y < BROW_Y - 26.0 || p.y > BROW_Y + 38.0 || p.z < BROW_Z - 40.0) return;
    vec3 m = browMove(p);
    const float e = 0.25;
    vec3 jx = vec3(1.0, 0.0, 0.0) + (browMove(p + vec3(e, 0.0, 0.0)) - m) / e;
    vec3 jy = vec3(0.0, 1.0, 0.0) + (browMove(p + vec3(0.0, e, 0.0)) - m) / e;
    vec3 jz = vec3(0.0, 0.0, 1.0) + (browMove(p + vec3(0.0, 0.0, e)) - m) / e;
    nrm = normalize(cross(jy, jz) * nrm.x + cross(jz, jx) * nrm.y + cross(jx, jy) * nrm.z);
    pos = (p + m) * 0.001;
  }
`.replaceAll('BROW_Y', BROW_Y.toFixed(2)).replaceAll('BROW_Z', BROW_Z.toFixed(2));

export const SCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const SCREEN_FRAGMENT = /* glsl */ `
  uniform sampler2D tChrome;   // linear HDR, premultiplied by coverage
  uniform float uExposure;
  uniform float uPremultiply;
  varying vec2 vUv;

  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  void main() {
    vec4 c = texture2D(tChrome, vUv);
    vec3 col = pow(aces(c.rgb / max(c.a, 0.001) * uExposure), vec3(1.0 / 2.2));
    gl_FragColor = vec4(uPremultiply > 0.5 ? col * c.a : col, c.a);
  }
`;
