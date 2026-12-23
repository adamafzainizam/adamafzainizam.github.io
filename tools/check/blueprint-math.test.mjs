import test from 'node:test';
import assert from 'node:assert/strict';
import { MARGIN, GAP, layoutViews, sheetLines, dimH, turnBetween } from '../../assets/js/blueprint-math.js';

test('a turn goes the short way round, also past straight left', () => {
  assert.ok(Math.abs(turnBetween(3, 3.2 - 2 * Math.PI) - 0.2) < 1e-9);
  assert.ok(Math.abs(turnBetween(3.2 - 2 * Math.PI, 3) + 0.2) < 1e-9);
  assert.ok(Math.abs(turnBetween(1, 0.7) + 0.3) < 1e-9);
});
const size = { x: 131, y: 222, z: 196 }, drop = 35;
test('the three views line up, keep one scale and stay on the sheet with the jaw wide open', () => {
  for (const [w, h] of [[528, 722], [358, 448], [288, 360], [900, 1100], [700, 500], [650, 900]]) {
    const { s, plan, front, side } = layoutViews(w, h, size, drop);
    assert.equal(plan.x, front.x); assert.equal(front.y, side.y); assert.equal(plan.w, front.w); assert.equal(front.h, side.h);
    assert.ok(Math.abs(side.w - plan.h) < 1e-9, 'depth is the same in the side view and the plan');
    assert.ok(Math.abs(side.x - front.x - front.w - GAP * s) < 1e-9 && Math.abs(front.y - plan.y - plan.h - GAP * s) < 1e-9);
    assert.ok(front.x >= MARGIN.left - 1e-6 && plan.y >= MARGIN.top - 1e-6);
    assert.ok(side.x + side.w <= w - MARGIN.right + 1e-6 && front.y + front.h + drop * s <= h - MARGIN.bottom + 1e-6);
  }
});
test('sizes follow the jaw, and nothing in the drawing is NaN', () => {
  const L = layoutViews(528, 722, size, drop);
  assert.match(sheetLines(L, size, 0), />222</);
  assert.match(sheetLines(L, size, 20.4), />242</);
  assert.doesNotMatch(sheetLines(L, size, 20), /NaN|undefined/);
});
test('a label that would not fit its line is left out', () => {
  assert.match(dimH(0, 200, 10, 0, '200 px'), /200 px/);
  assert.doesNotMatch(dimH(0, 40, 10, 0, '40 px'), /40 px/);
});
