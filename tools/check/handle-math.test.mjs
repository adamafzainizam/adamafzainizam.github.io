// Unit tests for the stage 3a handle maths. Run: node --test tools/check/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JAW, FANG, HEAD, clamp, jawReadout, fangReadout, headReadout,
  jawFromDrag, fangScaleFromDrag, headFromDrag, stepJaw, stepFang, stepHead, isPosed,
} from '../../assets/js/handle-math.js';

const deg = d => d * Math.PI / 180;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('limits match the spec', () => {
  assert.deepEqual([JAW.rest, JAW.min, JAW.max, JAW.stepDeg], [0.24, 0.10, 0.75, 2]);
  assert.deepEqual([FANG.min, FANG.max, FANG.stepMm], [0.5, 1.8, 1]);
  near(HEAD.min, -1.3); near(HEAD.max, 0.7);
  assert.equal(HEAD.perPx, 0.006);
  assert.equal(HEAD.stepDeg, 5);
});

test('clamp keeps a value in range', () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(clamp(0.5, 0, 1), 0.5);
});

test('jaw readout is degrees opened past rest', () => {
  assert.equal(jawReadout(0.24), 'jaw 0°');
  assert.equal(jawReadout(0.24 + deg(10)), 'jaw 10°');
  assert.equal(jawReadout(0.24 - deg(0.2)), 'jaw 0°'); // no "-0°"
  assert.equal(jawReadout(0.24 - deg(5)), 'jaw -5°');
});

test('fang readout is mm with one decimal', () => {
  assert.equal(fangReadout(21.94), '21.9 mm');
  assert.equal(fangReadout(8), '8.0 mm');
});

test('head readout is degrees left or right of straight ahead', () => {
  assert.equal(headReadout(0), 'head straight');
  assert.equal(headReadout(deg(0.3)), 'head straight');
  assert.equal(headReadout(0.3), 'head 17° right');
  assert.equal(headReadout(-0.3), 'head 17° left');
});

test('jaw follows a vertical drag along its arc and clamps', () => {
  near(jawFromDrag(0.24, 50, 100), 0.74);
  assert.equal(jawFromDrag(0.24, 500, 100), 0.75);
  assert.equal(jawFromDrag(0.24, -500, 100), 0.10);
  near(jawFromDrag(0.24, 5, 2), 0.24 + 5 / 20); // tiny arm treated as 20 px
});

test('fang scale follows the pointer along the fang axis and clamps', () => {
  const gum = { x: 0, y: 0 }, tip = { x: 0, y: 10 };
  near(fangScaleFromDrag(1, gum, tip, { x: 0, y: 15 }), 1.5);
  near(fangScaleFromDrag(1, gum, tip, { x: 7, y: 15 }), 1.5); // off-axis motion ignored
  assert.equal(fangScaleFromDrag(1, gum, tip, { x: 0, y: 40 }), 1.8);
  assert.equal(fangScaleFromDrag(1, gum, tip, { x: 0, y: -10 }), 0.5);
  near(fangScaleFromDrag(1.2, gum, tip, { x: 0, y: 5 }), 0.6);
  assert.equal(fangScaleFromDrag(1.3, gum, { x: 1, y: 2 }, { x: 0, y: 40 }), 1.3); // tip within 4 px of gum
});

test('head follows a horizontal drag and clamps', () => {
  near(headFromDrag(-0.3, 100), 0.3);
  near(headFromDrag(-0.3, 1000), 0.7);
  near(headFromDrag(-0.3, -1000), -1.3);
});

test('keyboard steps', () => {
  near(stepJaw(0.24, 1), 0.24 + deg(2));
  near(stepJaw(0.75, 1), 0.75);
  near(stepFang(1, 20, 1), 1.05);
  near(stepFang(1, 20, -1), 0.95);
  near(stepFang(1.8, 20, 1), 1.8);
  near(stepHead(0, -1), -deg(5));
  near(stepHead(0.7, 1), 0.7);
});

test('posed means anything differs from the default', () => {
  const base = { jaw: 0.24, scales: [1, 1, 1, 1], heldYaw: null };
  assert.equal(isPosed(base), false);
  assert.equal(isPosed({ ...base, jaw: 0.3 }), true);
  assert.equal(isPosed({ ...base, scales: [1, 1.2, 1, 1] }), true);
  assert.equal(isPosed({ ...base, heldYaw: -0.3 }), true);
});
