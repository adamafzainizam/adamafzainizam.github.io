// Stage 4 beat pad: pattern, timing, layout. Run: node --test tools/check/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, STEPS, BPM, PADS, padId, defaultPattern, emptyPattern, bassHz, stepSeconds, changeBpm, neighbour } from '../../assets/js/beat-math.js';

test('patterns: a filled one to start with, an empty one to clear to, never shared', () => {
  const p = defaultPattern();
  for (const t of TRACKS) assert.ok(p[t].length === STEPS && p[t].some(Boolean) && !emptyPattern()[t].some(Boolean));
  p.kick[1] = true;
  assert.equal(defaultPattern().kick[1], false);
});

test('tempo: sixteenths, in limits', () => {
  assert.equal(stepSeconds(120), 0.125);
  assert.equal(changeBpm(BPM.max, 1), BPM.max);
  assert.equal(changeBpm(BPM.min, -1), BPM.min);
  assert.equal(changeBpm(140, 1), 145);
  for (let i = 0; i < STEPS; i++) assert.ok(bassHz(i) > 35 && bassHz(i) < 60);
});

test('arrow keys reach every pad and stop at the edges', () => {
  assert.equal(new Set(PADS.map(p => p.id)).size, TRACKS.length * STEPS);
  const seen = new Set([padId('kick', 0)]);
  for (const id of seen) for (const a of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) seen.add(neighbour(id, a));
  assert.equal(seen.size, PADS.length);
  assert.equal(neighbour('kick-0', 'ArrowUp'), 'kick-0');
  assert.equal(neighbour('bass-15', 'ArrowRight'), 'bass-15');
  assert.equal(neighbour('kick-3', 'ArrowDown'), 'snare-3');
});
