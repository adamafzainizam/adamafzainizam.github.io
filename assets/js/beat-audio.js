// Stage 4: the beat pad's sounds and clock, plain Web Audio, no samples. Nothing here runs until play is pressed.

import { STEPS, TRACKS, bassHz, stepSeconds } from './beat-math.js';

const LOOKAHEAD = 0.12;  // seconds scheduled ahead of the clock
const LEVEL = 0.85;      // output, after the limiter
const TICK = 25;         // ms between looks

// The four voices on any (also offline) context. hit(track, time, step).
export function makeKit(ctx, out) {
  const master = ctx.createGain(), squash = ctx.createDynamicsCompressor(), level = ctx.createGain();
  const trim = ctx.createGain(), limit = ctx.createWaveShaper(); // the shaper's curve ends at 1, so nothing gets past it
  trim.gain.value = 0.6;
  limit.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1; return Math.tanh(1.6 * x) / Math.tanh(1.6); });
  squash.threshold.value = -14; squash.ratio.value = 6; squash.attack.value = 0.003; squash.release.value = 0.12;
  level.gain.value = LEVEL;
  master.connect(squash).connect(trim).connect(limit).connect(level).connect(out);

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) curve[i] = Math.tanh((i / 511.5 - 1) * 3.2);

  const gain = (t, peak, len, attack = 0.001) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    return g;
  };
  const filter = (type, hz, q = 0.7) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f; };
  const drive = () => { const d = ctx.createWaveShaper(); d.curve = curve; d.oversample = '2x'; return d; };
  const osc = (type, hz, t, len) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(hz, t); o.start(t); o.stop(t + len); return o; };
  const hiss = (t, len) => { const n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; n.start(t, Math.random() * 0.5); n.stop(t + len); return n; };

  const voices = {
    kick(t) {
      const o = osc('sine', 170, t, 0.42);
      o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
      o.connect(gain(t, 1, 0.4)).connect(drive()).connect(master);
      hiss(t, 0.02).connect(filter('highpass', 2500)).connect(gain(t, 0.25, 0.015)).connect(master); // the click
    },
    snare(t) {
      hiss(t, 0.24).connect(filter('bandpass', 1900, 0.6)).connect(gain(t, 0.9, 0.22)).connect(master);
      const o = osc('triangle', 230, t, 0.14);
      o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
      o.connect(gain(t, 0.5, 0.13)).connect(master);
      for (const d of [0.012, 0.024]) hiss(t + d, 0.03).connect(filter('bandpass', 1500, 1)).connect(gain(t + d, 0.4, 0.025)).connect(master); // a little clap
    },
    hat(t, step) {
      const len = step % 8 === 6 ? 0.16 : 0.045; // one open hat per half bar
      hiss(t, len + 0.02).connect(filter('highpass', 7800)).connect(gain(t, step % 4 === 0 ? 0.32 : 0.2, len)).connect(master);
    },
    bass(t, step) {
      const hz = bassHz(step), len = 0.34, low = filter('lowpass', 900, 3);
      low.frequency.setValueAtTime(900, t);
      low.frequency.exponentialRampToValueAtTime(160, t + len);
      const g = gain(t, 0.55, len, 0.006);
      osc('sawtooth', hz, t, len).connect(g);
      osc('square', hz * 2.006, t, len).connect(g); // an octave up and slightly off, so phone speakers carry it
      g.connect(drive()).connect(low).connect(master);
    },
  };
  return { hit: (track, t, step) => voices[track](t, step), level };
}

// The clock. pattern() and bpm() are read live, so edits are heard on the next step.
export function makeSequencer({ pattern, bpm }) {
  let ctx = null, kit = null, timer = 0, next = 0, step = 0, queue = [];
  const schedule = () => {
    while (next < ctx.currentTime - 0.02) { next += stepSeconds(bpm()); step = (step + 1) % STEPS; } // after a stall, skip what was missed
    while (next < ctx.currentTime + LOOKAHEAD) {
      const p = pattern(), hits = TRACKS.filter(t => p[t][step]);
      for (const t of hits) kit.hit(t, next, step);
      queue.push({ t: next, step, hits });
      next += stepSeconds(bpm());
      step = (step + 1) % STEPS;
    }
  };
  return {
    get started() { return !!ctx; },
    get playing() { return !!timer; },
    get context() { return ctx; },
    // Must be called from a click or key press. Resolves once sound can run.
    async play() {
      if (timer) return;
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
        kit = makeKit(ctx, ctx.destination);
      }
      timer = -1; // starting: a second press before resume() settles must be able to stop it
      await ctx.resume();
      if (timer !== -1) return;
      next = ctx.currentTime + 0.06; step = 0; queue = [];
      schedule();
      timer = setInterval(schedule, TICK);
    },
    stop() {
      if (!timer) return;
      if (timer !== -1) clearInterval(timer);
      timer = 0; queue = [];
      // Fade this kit out with whatever it still has scheduled, and start clean on a new one.
      const old = kit.level;
      old.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      setTimeout(() => old.disconnect(), 200);
      kit = makeKit(ctx, ctx.destination);
    },
    // One sound now, for pressing a drum key; only once the visitor has asked for sound.
    preview(track) {
      if (ctx?.state !== 'running' || timer) return;
      kit.hit(track, ctx.currentTime + 0.02, 0);
    },
    // Steps that have been heard since the last call.
    heard() {
      if (!ctx) return [];
      const now = ctx.currentTime - (ctx.outputLatency || 0), out = [];
      while (queue.length && queue[0].t <= now) out.push(queue.shift());
      return out;
    },
  };
}
