// Stage 3b expression presets and their spring. Run: node --test tools/check/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXPRESSIONS, DEFAULT_EXPRESSION, springFace } from '../../assets/js/expressions.js';
import { BROW_Y, BROW_Z } from '../../assets/js/skull-shaders.js';

const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const base = JSON.parse(read('tools/blender/model-baseline.json'));

test('angry is the default and is exactly the furrow that used to be baked in', () => {
  assert.equal(DEFAULT_EXPRESSION, 'angry');
  const { brow_drop: drop, brow_fwd: fwd } = base.look;
  assert.deepEqual(EXPRESSIONS.angry.brow, [drop, fwd, 0, drop, fwd, 0]);
});

test('the shader measures from the brow Blender measured', () => {
  assert.equal(BROW_Y, base.brow.innerY);
  assert.equal(BROW_Z, base.brow.frontZ);
});

test('presets: neutral is flat, sad and angry are even, confused and suspicious are lopsided', () => {
  const even = ({ brow: b }) => [0, 1, 2].every(i => b[i] === b[i + 3]);
  assert.ok(EXPRESSIONS.neutral.brow.every(v => v === 0));
  assert.ok(even(EXPRESSIONS.sad) && EXPRESSIONS.sad.brow[0] < 0 && EXPRESSIONS.sad.brow[2] > 0);
  assert.ok(!even(EXPRESSIONS.confused) && !even(EXPRESSIONS.suspicious));
  for (const e of Object.values(EXPRESSIONS)) assert.ok(e.brow.length === 6 && e.brow.every(v => Math.abs(v) <= 12) && e.label);
});

test('the page offers every preset, with the default checked', () => {
  const html = read('index.html');
  const radios = [...html.matchAll(/<input type="radio" name="skull-face" value="(\w+)"( checked)?/g)];
  assert.deepEqual(radios.map(r => r[1]).sort(), Object.keys(EXPRESSIONS).sort());
  assert.deepEqual(radios.filter(r => r[2]).map(r => r[1]), [DEFAULT_EXPRESSION]);
});

test('the spring lands exactly on the target and then reports rest', () => {
  const now = [...EXPRESSIONS.angry.brow], v = [0, 0, 0, 0, 0, 0], to = EXPRESSIONS.sad.brow;
  let steps = 0;
  while (springFace(now, v, to, 1 / 60)) assert.ok(++steps < 240, 'never settles');
  assert.ok(steps > 10, 'jumped');
  assert.deepEqual(now, to);
  assert.equal(springFace(now, v, to, 1 / 60), false);
});
