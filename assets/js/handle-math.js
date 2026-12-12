// Stage 3a handle maths: limits, drag-to-value, keyboard steps and readouts.
// No DOM and no three.js, so it runs under `node --test tools/check/*.test.mjs`.

const DEG = Math.PI / 180;

export const JAW = { rest: 0.24, min: 0.10, max: 0.75, stepDeg: 2 };   // Mandible rotation.x, positive opens
export const FANG = { min: 0.5, max: 1.8, stepMm: 1 };                  // scale along the fang, from the gumline
const HEAD_BASE = -0.3, HEAD_RANGE = 1;                                 // hero.js BASE_YAW and TOUCH_RANGE
export const HEAD = {
  base: HEAD_BASE, range: HEAD_RANGE, min: HEAD_BASE - HEAD_RANGE, max: HEAD_BASE + HEAD_RANGE,
  perPx: 0.006, stepDeg: 5,
};

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wholeDeg = rad => Math.round(rad / DEG) || 0; // `|| 0` turns -0 into 0

export const jawReadout = rx => `jaw ${wholeDeg(rx - JAW.rest)}°`;
export const fangReadout = mm => `${mm.toFixed(1)} mm`;
export function headReadout(yaw) {
  const d = wholeDeg(yaw);
  return d === 0 ? 'head straight' : `head ${Math.abs(d)}° ${d > 0 ? 'right' : 'left'}`;
}

// Pointer moved dyPx down; the jaw swings so the chin roughly tracks it (arc length / radius).
export const jawFromDrag = (startRx, dyPx, armPx) => clamp(startRx + dyPx / Math.max(armPx, 20), JAW.min, JAW.max);

// The tip follows the pointer's projection onto the fang's on-screen axis (gum -> tip at drag start).
export function fangScaleFromDrag(startScale, gum, tip, p) {
  const ax = tip.x - gum.x, ay = tip.y - gum.y, len = Math.hypot(ax, ay);
  if (len < 4) return startScale;
  const along = ((p.x - gum.x) * ax + (p.y - gum.y) * ay) / len;
  return clamp(startScale * along / len, FANG.min, FANG.max);
}

export const headFromDrag = (startYaw, dxPx) => clamp(startYaw + dxPx * HEAD.perPx, HEAD.min, HEAD.max);

export const stepJaw = (rx, dir) => clamp(rx + dir * JAW.stepDeg * DEG, JAW.min, JAW.max);
export const stepFang = (scale, baseMm, dir) => clamp(scale + dir * FANG.stepMm / baseMm, FANG.min, FANG.max);
export const stepHead = (yaw, dir) => clamp(yaw + dir * HEAD.stepDeg * DEG, HEAD.min, HEAD.max);

export const isPosed = ({ jaw, scales, heldYaw }) =>
  heldYaw != null || Math.abs(jaw - JAW.rest) > 1e-4 || scales.some(s => Math.abs(s - 1) > 1e-4);
