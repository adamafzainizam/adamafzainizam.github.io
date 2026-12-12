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

// ---- Layout of the handles and callouts on screen (CSS px in the view).
export const HIT = 44;                     // handle hit area
export const CALLOUT = { w: 96, h: 20 };   // room kept for a callout ("fang 19.0 mm" is about 80 px)
export const RESET = { w: 72, h: 44 };     // reset button, top left of the view
const GAP = 4;                             // between a handle's hit area and its callout
const ROW = 26;                            // fang handles sit this far above / below the mouth's middle
const OUT = 34;                            // and this far out from the outermost fang tip

const clampIn = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : clamp(v, lo, hi));

// Boxes as {l, r, t, b}. A callout's box depends on its side (see layoutHandles).
export const hitBox = p => ({ l: p.x - HIT / 2, r: p.x + HIT / 2, t: p.y - HIT / 2, b: p.y + HIT / 2 });
export function calloutBox(c) {
  const l = c.side > 0 ? c.x : c.side < 0 ? c.x - CALLOUT.w : c.x - CALLOUT.w / 2;
  return { l, r: l + CALLOUT.w, t: c.y - CALLOUT.h / 2, b: c.y + CALLOUT.h / 2 };
}
export const boxesMeet = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

// a: screen anchors from SkullApi.anchors(). Returns { id: { anchor, handle, callout: {x, y, side} } }.
// side +1: the callout starts at x and runs right; -1: it ends at x; 0: centred on x.
// Fang handles do not sit on the tips (the upper and lower tips overlap on screen): they stand in two columns
// either side of the mouth, upper row above lower row, and a leader runs back to each tip.
export function layoutHandles(a, W, H) {
  const out = {};
  const half = HIT / 2;
  const besideX = (x, side) => x + side * (half + GAP);
  const inX = (x, side) => clampIn(x, side > 0 ? half : half + GAP + CALLOUT.w, side > 0 ? W - half - GAP - CALLOUT.w : W - half);
  const inY = y => clampIn(y, half, H - half);

  // Jaw: on the chin; its callout goes away from the hinge, the side the jaw's radius line doesn't cover.
  {
    const room = side => (side > 0 ? W - a.chin.x : a.chin.x) >= half + GAP + CALLOUT.w;
    let side = a.chin.x <= a.hinge.x ? -1 : 1;
    if (!room(side) && room(-side)) side = -side;
    const handle = { x: inX(a.chin.x, side), y: inY(a.chin.y) };
    out.jaw = { anchor: a.chin, handle, callout: { x: besideX(handle.x, side), y: handle.y, side } };
  }
  const keys = Object.keys(a.fangs);
  if (keys.length) {
    const tips = keys.map(k => a.fangs[k].tip);
    const midX = tips.reduce((s, t) => s + t.x, 0) / tips.length;
    const midY = tips.reduce((s, t) => s + t.y, 0) / tips.length;
    const reach = Math.max(...tips.map(t => Math.abs(t.x - midX)));
    const sides = {};
    for (const k of keys) {
      // Subject's left (L) and right (R) go on opposite sides of the mouth: whichever tip is further right.
      const pair = a.fangs[k.endsWith('L') ? k.slice(0, -1) + 'R' : k.slice(0, -1) + 'L'];
      const mine = a.fangs[k].tip.x, theirs = pair ? pair.tip.x : midX;
      sides[k] = mine === theirs ? (k.endsWith('L') ? 1 : -1) : mine > theirs ? 1 : -1;
    }
    const colX = side => inX(midX + side * (reach + OUT), side);
    const rowY = k => inY(midY + (k.startsWith('upper') ? -ROW : ROW));
    if (colX(1) - colX(-1) >= HIT) {
      for (const k of keys) {
        const side = sides[k], handle = { x: colX(side), y: rowY(k) };
        out[k] = { anchor: a.fangs[k].tip, handle, callout: { x: besideX(handle.x, side), y: handle.y, side } };
      }
    } else {
      // The head is turned so far that one side has no room: one column of four on the roomier side.
      const side = midX < W / 2 ? 1 : -1, x = colX(side);
      const order = ['upper', 'lower'].flatMap(r => keys.filter(k => k.startsWith(r)).sort((p, q) => sides[p] - sides[q]));
      const step = HIT + GAP, top = clampIn(midY - (order.length - 1) / 2 * step, half, H - half - (order.length - 1) * step);
      order.forEach((k, i) => {
        const handle = { x, y: top + i * step };
        out[k] = { anchor: a.fangs[k].tip, handle, callout: { x: besideX(x, side), y: handle.y, side } };
      });
    }
    // Keep the fang handles above the jaw handle when they would crowd it (the head turned far, the jaw shut).
    const j = out.jaw.handle, jc = calloutBox(out.jaw.callout);
    const crowds = k => Math.hypot(out[k].handle.x - j.x, out[k].handle.y - j.y) < HIT + GAP
      || boxesMeet(jc, hitBox(out[k].handle)) || boxesMeet(jc, calloutBox(out[k].callout));
    if (keys.some(crowds)) {
      const ys = keys.map(k => out[k].handle.y);
      const lift = Math.min(Math.max(...ys) - (j.y - HIT - GAP), Math.min(...ys) - half);
      for (const k of keys) out[k].handle.y = out[k].callout.y = out[k].handle.y - Math.max(0, lift);
    }
  }

  // Head: on the crown, callout to the right (left if there's no room), kept clear of the reset button.
  {
    const side = a.crown.x + half + GAP + CALLOUT.w <= W ? 1 : -1;
    const handle = { x: inX(a.crown.x, side), y: inY(Math.max(a.crown.y, RESET.h + half)) };
    out.head = { anchor: a.crown, handle, callout: { x: besideX(handle.x, side), y: handle.y, side } };
  }
  return out;
}
