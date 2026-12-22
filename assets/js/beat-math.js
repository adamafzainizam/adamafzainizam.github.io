// Stage 4: the beat pad's pattern, timing and key layout. No DOM, audio or three.js, so it runs under node --test.

export const TRACKS = ['kick', 'snare', 'hat', 'bass'];
export const STEPS = 16;
export const BPM = { start: 140, min: 80, max: 180, step: 5 };

const row = on => Array.from({ length: STEPS }, (_, i) => on.includes(i));
// Half-time: the snare lands once a bar, on step 9.
export const defaultPattern = () => ({
  kick: row([0, 6, 10]),
  snare: row([8]),
  hat: row([0, 2, 4, 6, 7, 8, 10, 12, 13, 14, 15]),
  bass: row([0, 3, 6, 10, 13]),
});
export const emptyPattern = () => ({ kick: row([]), snare: row([]), hat: row([]), bass: row([]) });

// The bass plays F1, leaning up a semitone late in the bar and falling before it turns over.
export const bassHz = step => 43.65 * 2 ** ((step >= 13 ? -2 : step >= 10 ? 1 : 0) / 12);

export const stepSeconds = bpm => 60 / bpm / 4;
export const changeBpm = (bpm, dir) => Math.min(BPM.max, Math.max(BPM.min, bpm + dir * BPM.step));

// Every pad, row by row: the order they are built, read and tabbed through.
export const padId = (track, step) => `${track}-${step}`;
export const PADS = TRACKS.flatMap((track, row) => Array.from({ length: STEPS }, (_, step) => ({ id: padId(track, step), track, row, step })));

// Arrow keys: the next pad that way, or the same one at the edge.
export function neighbour(id, arrow) {
  const p = PADS.find(q => q.id === id);
  const step = p.step + (arrow === 'ArrowRight') - (arrow === 'ArrowLeft'), row = p.row + (arrow === 'ArrowDown') - (arrow === 'ArrowUp');
  return PADS.find(q => q.step === step && q.row === row)?.id ?? id;
}
