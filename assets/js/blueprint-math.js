// Stage 7: where the three views of the skull go on the sheet, and the SVG for lines and dimensions.
// No DOM and no three.js, so it runs under node --test. Sizes are in mm, positions in CSS px.

export const GAP = 30;                                   // mm between views
export const MARGIN = { left: 34, right: 6, top: 14, bottom: 38 }; // px, room for the dimensions
export const PAD = 6;                                    // mm drawn around each view

// Third angle: plan above the front view, right side view beside it, all in line. `drop` is how far (mm) the chin
// falls with the jaw wide open; its room is kept, so opening the jaw never moves or resizes the drawing.
export function layoutViews(w, h, { x, y, z }, drop) {
  const availW = w - MARGIN.left - MARGIN.right, availH = h - MARGIN.top - MARGIN.bottom;
  const s = Math.max(0.05, Math.min(availW / (x + GAP + z), availH / (z + GAP + y + drop)));
  const left = MARGIN.left + (availW - (x + GAP + z) * s) / 2, top = MARGIN.top + (availH - (z + GAP + y + drop) * s) / 2;
  const frontTop = top + (z + GAP) * s, sideLeft = left + (x + GAP) * s;
  return {
    s,
    plan: { x: left, y: top, w: x * s, h: z * s },
    front: { x: left, y: frontTop, w: x * s, h: y * s },
    side: { x: sideLeft, y: frontTop, w: z * s, h: y * s },
  };
}

// The short way round between two angles, so a drag past straight-left (where atan2 jumps from pi to -pi) stays smooth.
export const turnBetween = (from, to) => { const d = to - from; return d - 2 * Math.PI * Math.round(d / (2 * Math.PI)); };

const n = v => +v.toFixed(1);
const line = (x1, y1, x2, y2, cls = '') => `<path${cls && ` class="${cls}"`} d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}"/>`;
const arrow = (x, y, dx, dy) => `<path class="head" d="M${n(x)} ${n(y)}l${n(-dx * 8 - dy * 2.6)} ${n(-dy * 8 - dx * 2.6)}l${n(dy * 5.2)} ${n(dx * 5.2)}z"/>`;
// A label sits in a break in its line; `len` is the line's length, and a label too long for it is left out.
function label(text, len) {
  const w = text.length * 6.6 + 10;
  return w > len - 22 ? null : { half: w / 2, text };
}

// Dimension line from x1 to x2 at height y, with extension lines from `from`. dimV is the same, upright.
export function dimH(x1, x2, y, from, text) {
  const l = label(text, x2 - x1), m = (x1 + x2) / 2, past = Math.sign(y - from) * 5;
  return `<g class="dim">${line(x1, from, x1, y + past)}${line(x2, from, x2, y + past)}`
    + (l ? line(x1, y, m - l.half, y) + line(m + l.half, y, x2, y) + `<text x="${n(m)}" y="${n(y + 4)}">${text}</text>` : line(x1, y, x2, y))
    + `${arrow(x1, y, -1, 0)}${arrow(x2, y, 1, 0)}</g>`;
}
export function dimV(y1, y2, x, from, text) {
  const l = label(text, y2 - y1), m = (y1 + y2) / 2, past = Math.sign(x - from) * 5;
  return `<g class="dim">${line(from, y1, x + past, y1)}${line(from, y2, x + past, y2)}`
    + (l ? line(x, y1, x, m - l.half) + line(x, m + l.half, x, y2) + `<text transform="translate(${n(x + 4)} ${n(m)}) rotate(-90)">${text}</text>` : line(x, y1, x, y2))
    + `${arrow(x, y1, 0, -1)}${arrow(x, y2, 0, 1)}</g>`;
}

// Projection lines, the 45 degree mitre, the centre line and the live sizes. `fall`: mm the chin is below rest.
export function sheetLines({ s, plan: p, front: f, side: d }, { x, y, z }, fall) {
  const bottom = f.y + f.h + fall * s, right = f.x + f.w, planBottom = p.y + p.h;
  let out = '';
  for (const at of [f.x, right]) out += line(at, planBottom + 4, at, f.y - 4, 'thin');
  for (const at of [f.y, bottom]) out += line(right + 4, at, d.x - 4, at, 'thin');
  for (const at of [p.y, planBottom]) { const mx = d.x + planBottom - at; out += line(right + 4, at, mx, at, 'thin') + line(mx, at, mx, d.y - 4, 'thin'); }
  out += line(d.x - 8, planBottom + 8, d.x + d.w + 6, p.y - 6, 'thin');
  out += line(f.x + f.w / 2, p.y - 10, f.x + f.w / 2, bottom + 12, 'centre');
  return out + dimV(f.y, bottom, f.x - 20, f.x - 4, String(Math.round(y + fall)))
    + dimH(f.x, right, bottom + 24, bottom + 4, String(Math.round(x))) + dimH(d.x, d.x + d.w, bottom + 24, bottom + 4, String(Math.round(z)));
}
