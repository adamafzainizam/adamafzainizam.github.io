// GLSL for the skull renderer (assets/js/skull.js).
// Pass 1 (LUM_*): the skull lit in greyscale into a small offscreen target.
//   r = light, g = part (0 bone, 0.5 teeth, 1 fang), b = depth across the head's bounding sphere (0 near .. 1 far,
//   background cleared to 2), a = coverage.
// Chrome: a stock MeshStandardMaterial (with BROW patched in for the skull itself), rendered only inside the lens box (only while the lens is on).
// Dots (DOTS_FRAGMENT): one texel per braille dot, decides each dot from pass 1.
// Composite (COMPOSITE_*): full screen, draws the 2x4 braille cells and blends the chrome in under the lens.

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

export const LUM_VERTEX = /* glsl */ `
  #ifdef HAS_BROW
    ${BROW}
  #endif
  varying vec3 vNormal;
  varying vec3 vViewPos;
  #ifdef HAS_AO
    varying float vAo;
  #endif
  void main() {
    vec3 pos = position, nrm = normal;
    #ifdef HAS_BROW
      applyBrow(pos, nrm);
    #endif
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    vViewPos = mv.xyz;
    vNormal = normalMatrix * nrm;
    #ifdef HAS_AO
      vAo = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
    #endif
    gl_Position = projectionMatrix * mv;
  }
`;

// Light directions are in view space (camera looks down -Z), so the light stays put while the head turns.
export const LUM_FRAGMENT = /* glsl */ `
  uniform vec3 uKeyDir;
  uniform vec3 uFillDir;
  uniform float uBoost;     // per part light multiplier
  uniform float uPart;      // 0 bone, 0.5 teeth, 1 fang
  uniform float uAoRef;     // AO value treated as unoccluded
  uniform float uDepthNear; // view-space depth range for the back-fade
  uniform float uDepthFar;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  #ifdef HAS_AO
    varying float vAo;
  #endif
  void main() {
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(-vViewPos);
    float key = max(dot(n, uKeyDir), 0.0);
    float fill = max(dot(n, uFillDir), 0.0);
    float spec = pow(max(dot(n, normalize(uKeyDir + v)), 0.0), 28.0);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    float ao = 1.0;
    #ifdef HAS_AO
      ao = clamp(vAo / uAoRef, 0.0, 1.0);
      ao = ao * ao;
    #endif
    float depth = clamp((-vViewPos.z - uDepthNear) / (uDepthFar - uDepthNear), 0.0, 1.0);
    float l = (0.02 + pow(key, 1.4) * 0.95 + fill * 0.12 + rim * 0.4) * ao + spec * 0.6 * ao;
    l *= uBoost * mix(1.0, 0.55, depth);
    gl_FragColor = vec4(l, uPart, depth, 1.0);
  }
`;

export const COMPOSITE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Grid helpers shared by the dot pass and the composite. Lengths in CSS px, origin at the canvas top-left.
const GRID = /* glsl */ `
  uniform vec2 uSize;        // layout size, CSS px
  uniform float uScale;      // device px per CSS px
  uniform vec2 uCell;        // braille cell, CSS px (8 x 14)
  uniform float uPitch;      // dot pitch inside a cell, CSS px
  uniform vec2 uGrid;        // dot target size: 2 texels per cell across, 4 down

  // Centre of dot (ix, iy) of a cell, snapped to a device pixel so every dot has the same shape.
  vec2 dotCentre(vec2 cell, float ix, float iy) {
    vec2 o = (uCell - uPitch * vec2(1.0, 3.0)) * 0.5;
    vec2 c = cell * uCell + o + vec2(ix, iy) * uPitch;
    return (floor(c * uScale) + 0.5) / uScale;
  }
`;

// Dot pass: one texel per braille dot. Reads the light target around the dot and decides the dot.
// Output: r = on (0/1), g = k (0..1 position on the colour ramp), b = radius (CSS px), a = brightness.
export const DOTS_FRAGMENT = /* glsl */ `
  uniform sampler2D tLum;
  uniform float uDotMin;     // dot radius at the threshold, CSS px
  uniform float uDotMax;     // dot radius at full light, CSS px
  uniform float uThreshLo;   // light below which no dot is drawn
  uniform float uThreshHi;   // light at which every dot of a cell is on
  uniform float uGain;       // light multiplier before the ramp
  uniform float uPulse;      // 0..1, already decayed
  uniform float uGamma;      // tone curve on the light (> 1 = more contrast)
  uniform float uAo;         // strength of the depth-difference occlusion
  uniform float uEdge;       // depth step (sphere units) that counts as an edge
  uniform float uRimLight;   // light given to dots on the near side of an edge
  uniform float uFangLight;  // minimum light on a fang
  uniform float uTeeth;      // light multiplier on ordinary teeth
  ${GRID}

  vec4 lumAt(vec2 css) { return texture2D(tLum, vec2(css.x / uSize.x, 1.0 - css.y / uSize.y)); }
  float depthAt(vec2 css) { vec4 t = lumAt(css); return mix(2.0, t.b, step(0.5, t.a)); }

  // Ordered-dither rank of each of the 8 dots in a cell, so a cell fills in like a braille glyph as light rises.
  float rank(float ix, float iy) {
    int i = int(iy) * 2 + int(ix);
    if (i == 0) return 0.0; if (i == 1) return 5.0;
    if (i == 2) return 3.0; if (i == 3) return 6.0;
    if (i == 4) return 7.0; if (i == 5) return 2.0;
    if (i == 6) return 4.0; return 1.0;
  }

  void main() {
    vec2 tx = floor(gl_FragCoord.xy);
    float row = uGrid.y - 1.0 - tx.y;                    // from the top
    vec2 cell = vec2(floor(tx.x / 2.0), floor(row / 4.0));
    float ix = tx.x - cell.x * 2.0, iy = row - cell.y * 4.0;
    vec2 c = dotCentre(cell, ix, iy);

    vec4 s = lumAt(c);
    float light = pow(max(s.r, 0.0), uGamma) * s.a;
    float part = s.g;
    float fangSize = 1.0;
    if (s.a > 0.5) {
      float dc = s.b;
      // Occlusion from nearer surfaces around this dot: deepens the sockets under the brow and the mouth gap.
      float occ = 0.0;
      for (int i = 0; i < 8; i++) {
        float ang = float(i) * 0.7853982 + 0.3927;
        vec2 dir = vec2(cos(ang), sin(ang));
        occ += clamp((dc - depthAt(c + dir * uCell.x * 1.25) - 0.008) / 0.05, 0.0, 1.0);
        occ += clamp((dc - depthAt(c + dir * uCell.x * 2.6) - 0.012) / 0.07, 0.0, 1.0);
      }
      light *= 1.0 - uAo * clamp(occ / 10.0, 0.0, 1.0);
      // Edges one dot pitch away: a nearer neighbour cuts a dark outline; the outer silhouette gets a lit rim.
      float nearer = 0.0, rim = 0.0, fangNear = 0.0, ledge = 0.0;
      for (int i = 0; i < 4; i++) {
        float ang = float(i) * 1.5707963;
        vec4 n = lumAt(c + vec2(cos(ang), sin(ang)) * uPitch * 1.4);
        float dn = mix(2.0, n.b, step(0.5, n.a));
        nearer = max(nearer, dc - dn);
        rim = max(rim, step(1.5, dn));
        ledge = max(ledge, step(0.5, sin(ang)) * (dn - dc)); // the surface drops away below this dot: brow ledge, nose, teeth tops
        fangNear = max(fangNear, step(0.92, n.g) * step(0.5, n.a) * step(dn, dc + 0.01) * step(0.5, abs(cos(ang)))); // widen sideways only
      }
      if (part > 0.75 || fangNear > 0.5) {
        fangSize = part > 0.75 ? mix(0.7, 1.15, smoothstep(0.75, 1.0, s.g)) : 0.8; // thinner toward the tips
        part = 1.0; light = max(light, uFangLight); nearer = 0.0;
      }
      else if (part > 0.25) light *= uTeeth;
      if (rim > 0.5 || ledge > uEdge) light = max(light, uRimLight);
      if (nearer > uEdge) light = 0.0;
    }
    light = light * uGain * (1.0 + uPulse * 0.35) + uPulse * 0.04 * s.a;

    float t = (rank(ix, iy) + 0.5) / 8.0;
    float on = step(mix(uThreshLo, uThreshHi, t), light);
    float k = clamp((light - uThreshLo) / (1.0 - uThreshLo), 0.0, 1.0);
    float r = mix(uDotMin, uDotMax, sqrt(k)) * (1.0 + uPulse * 0.25) * fangSize;
    float bright = mix(0.55, 1.0, k) * (1.0 + uPulse * 0.25);
    gl_FragColor = vec4(on, k, r, bright);
  }
`;

// Composite: full screen. One fetch of this pixel's dot, then the lens ring and the chrome blend.
export const COMPOSITE_FRAGMENT = /* glsl */ `
  uniform sampler2D tDots;
  uniform sampler2D tChrome;
  uniform vec3 uChromeBox;   // the chrome target's window: x, y (device px from the top-left), size
  uniform float uDotMin;
  uniform vec3 uDotLo;       // dim dot colour (sRGB, the page field's rgb(157 182 230))
  uniform vec3 uDotHi;       // bright dot colour (sRGB, near white)
  uniform vec3 uLens;        // x, y (CSS px), strength 0..1
  uniform float uLensRadius; // CSS px
  uniform float uLensSoft;   // soft edge, CSS px
  uniform float uRing;       // brightness of the braille ring around the lens
  uniform float uPremultiply;
  ${GRID}
  varying vec2 vUv;

  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  void main() {
    vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;         // CSS px, top-left origin
    vec2 cell = floor(p / uCell);
    vec2 local = p - cell * uCell;
    vec2 o = (uCell - uPitch * vec2(1.0, 3.0)) * 0.5;
    float ix = clamp(floor((local.x - o.x) / uPitch + 0.5), 0.0, 1.0);
    float iy = clamp(floor((local.y - o.y) / uPitch + 0.5), 0.0, 3.0);
    vec2 c = dotCentre(cell, ix, iy);
    vec4 d = texelFetch(tDots, ivec2(int(cell.x * 2.0 + ix), int(uGrid.y - 1.0 - (cell.y * 4.0 + iy))), 0);
    float on = d.r, k = d.g, r = d.b, bright = d.a;

    // Lens reticle: a ring of dots just outside the lens edge.
    float strength = uLens.z;
    float R = uLensRadius * (0.55 + 0.45 * strength);
    float dc = distance(c, uLens.xy);
    float ring = strength * uRing * (1.0 - smoothstep(0.0, uPitch * 0.9, abs(dc - R - uPitch)));
    if (ring > 0.01) {
      if (on < 0.5) { r = uDotMin; bright = 0.0; k = 0.0; }
      on = 1.0;
      bright = max(bright, ring);
      k = max(k, ring * 0.6);
    }

    float aa = 0.7 / uScale;
    float dotA = on * (1.0 - smoothstep(r - aa, r + aa, distance(p, c)));
    vec3 dotCol = mix(uDotLo, uDotHi, smoothstep(0.15, 1.0, k)) * min(bright, 1.0);
    float a = dotA * clamp(bright, 0.0, 1.0);
    vec3 col = dotCol * dotA;                            // premultiplied

    if (strength > 0.001) {
      float m = (1.0 - smoothstep(R - uLensSoft, R, distance(p, uLens.xy))) * smoothstep(0.0, 0.35, strength);
      vec2 q = (p * uScale - uChromeBox.xy) / uChromeBox.z;
      vec4 ch = texture2D(tChrome, vec2(q.x, 1.0 - q.y)); // linear HDR, premultiplied by coverage
      ch *= step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
      vec3 chrome = pow(aces(ch.rgb / max(ch.a, 0.001) * 1.1), vec3(1.0 / 2.2));
      float ca = ch.a * m;
      col = col * (1.0 - ca) + chrome * ca;
      a = a * (1.0 - ca) + ca;
    }

    if (uPremultiply > 0.5) gl_FragColor = vec4(col, a);
    else gl_FragColor = vec4(a > 0.0 ? col / a : vec3(0.0), a);
  }
`;
