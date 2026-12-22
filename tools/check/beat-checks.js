// Stage 4 browser checks: the beat pad.
// playwright-cli open --config=tools/check/gpu.json, then run-code "$(cat tools/check/beat-checks.js)" with the server on :4000.
// Every value in the returned object should be true (errors empty); `info` is for reading.
async page => {
  const out = { info: {} }, errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  const url = 'http://127.0.0.1:4000/', wait = ms => page.waitForTimeout(ms), ev = (f, a) => page.evaluate(f, a);
  const open = async () => {
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.skull === 'live', null, { timeout: 15000 });
    await wait(400); out.waitsToLoad = out.waitsToLoad !== false && !(await ev(() => document.querySelector('#beat').dataset.beat));
    await ev(() => { const e = document.querySelector('.beat'); scrollTo({ top: e.getBoundingClientRect().bottom + scrollY - innerHeight, behavior: 'instant' }); });
    await page.waitForFunction(() => document.querySelector('#beat').dataset.beat, null, { timeout: 9000 });
    await wait(900);
  };
  const state = () => ev(async () => { const { beatPad: b } = await import('/assets/js/beat-pad.js'); return { bpm: b.bpm, playing: b.seq.playing, started: b.seq.started, pattern: b.pattern }; });
  // the middle of a pad or control, through its button
  const spot = id => ev(id => { const r = document.querySelector(`#beat [data-key="${id}"], #beat [data-beat-key="${id}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }, id);
  const click = async id => { const s = await spot(id); await page.mouse.click(s.x, s.y); await wait(80); };

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open();
  out.live = await ev(() => document.querySelector('#beat').dataset.beat === 'live');
  out.silentAtFirst = !(await state()).started;
  await click('snare-3');
  let s = await state();
  out.editsWithoutSound = s.pattern.snare[3] && !s.started;
  await click('snare-3');

  // every pad answers a click at its middle and near its corners, and is drawn right where its button is
  out.padsHit = await ev(() => [...document.querySelectorAll('.beat-key')].every(b => {
    const r = b.getBoundingClientRect();
    return [[0.5, 0.5], [0.04, 0.04], [0.96, 0.96], [0.04, 0.96], [0.96, 0.04]].every(([u, v]) => document.elementFromPoint(r.x + r.width * u, r.y + r.height * v) === b);
  }));
  out.drawnOnButtons = await ev(async () => {
    const { beatPad: { pad } } = await import('/assets/js/beat-pad.js'), { Vector3 } = await import('three'), c = document.querySelector('.beat-canvas').getBoundingClientRect();
    return pad.pads.every(p => {
      const b = document.querySelector(`[data-key="${p.id}"]`).getBoundingClientRect(), v = p.mesh.getWorldPosition(new Vector3()).project(pad.camera);
      return Math.hypot((v.x + 1) / 2 * c.width + c.left - b.left - b.width / 2, (1 - v.y) / 2 * c.height + c.top - b.top - b.height / 2) < 0.6;
    });
  });
  out.noFlatStyleShowing = await ev(() => { const b = document.querySelector('[data-key="kick-0"]'); b.setAttribute('data-now', ''); const c = getComputedStyle(b).backgroundColor; b.removeAttribute('data-now'); return c === 'rgba(0, 0, 0, 0)'; });
  const big = await spot('bass-15'); out.info.pad = { w: +big.w.toFixed(1), h: +big.h.toFixed(1) }; out.padBigEnough = big.w >= 60 && big.h >= 60;
  out.allRowsInView = await ev(() => { const r = document.querySelector('.beat-view').getBoundingClientRect(); return r.top > 65 && r.bottom <= innerHeight; });

  // it waits past the footer, a screen of nothing in between, with no link to it
  out.belowFooter = await ev(() => { const f = document.querySelector('footer').getBoundingClientRect(), t = document.querySelector('.beat-head').getBoundingClientRect(); return t.top - f.bottom >= innerHeight * 0.5; });
  out.nothingLinksToIt = await ev(() => !document.querySelector('a[href*="#beat"]'));

  // play: the steps heard are on time
  await ev(async () => {
    const { beatPad: b } = await import('/assets/js/beat-pad.js');
    window.log = { beats: [] };
    const head = b.pad.playhead;
    b.pad.playhead = (step, hits) => { if (step >= 0) log.beats.push([performance.now(), step]); head(step, hits); };
  });
  await click('play'); await wait(4200);
  s = await state();
  const log = await ev(() => window.log), gaps = log.beats.slice(1).map((b, i) => b[0] - log.beats[i][0]);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  out.info.beats = { n: log.beats.length, meanGap: +mean.toFixed(1), want: 107.1, worst: +Math.max(...gaps.map(g => Math.abs(g - 107.1))).toFixed(1) };
  out.playing = s.playing && (await ev(() => document.querySelector('[data-beat-key="play"]').textContent)) === 'stop';
  out.onTime = Math.abs(mean - 107.1) < 2 && log.beats.every((b, i) => !i || b[1] === (log.beats[i - 1][1] + 1) % 16);
  await page.screenshot({ path: 'beat-playing.png' });
  await click('faster'); out.tempo = (await state()).bpm === 145 && /145 bpm/.test(await ev(() => document.querySelector('.beat-bpm').textContent));
  await click('play'); out.stops = !(await state()).playing;
  await click('play');
  await ev(() => document.querySelector('#contact').scrollIntoView({ behavior: 'instant' })); await wait(500);
  out.stopsOutOfSight = !(await state()).playing;
  // play pressed with the pads still below the screen: leaving must stop it too
  await ev(() => scrollTo({ top: document.querySelector('.beat-view').getBoundingClientRect().top + scrollY - innerHeight - 5, behavior: 'instant' })); await wait(300);
  await click('play'); await wait(300); const early = (await state()).playing;
  await ev(() => scrollTo({ top: 0, behavior: 'instant' })); await wait(500);
  out.stopsEvenIfPadsNeverSeen = early && !(await state()).playing;
  await open();
  await ev(() => document.querySelector('[data-beat-key="faster"]').focus());
  for (let i = 0; i < 10; i++) await page.keyboard.press('Enter');
  out.focusKeptAtLimit = (await state()).bpm === 180 && await ev(() => document.activeElement.dataset.beatKey === 'faster' && document.activeElement.getAttribute('aria-disabled') === 'true');
  // stop and play again at once: nothing from the old run is left, the new one runs
  await click('play'); await wait(400);
  await ev(() => { const b = document.querySelector('[data-beat-key="play"]'); b.click(); b.click(); }); await wait(400);
  out.restarts = (await state()).playing;
  await click('play');
  await open(); await click('clear');
  out.clears = Object.values((await state()).pattern).every(r => !r.some(Boolean));
  const word = () => ev(() => document.querySelector('[data-beat-key="clear"]').textContent);
  out.clearOffersUndo = await word() === 'undo'; await click('clear');
  out.undoes = (await state()).pattern.kick[0] && await word() === 'clear';
  await click('clear');
  // dragging paints a run of pads, once each; the pad goes in on the way down, before release
  const from = await spot('snare-2'), to = await spot('snare-6');
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await wait(60);
  out.reactsOnPress = (await state()).pattern.snare[2] && await ev(async () => (await import('/assets/js/beat-pad.js')).beatPad.pad.pads.find(p => p.id === 'snare-2').held);
  await page.mouse.move(to.x, to.y, { steps: 14 }); await page.mouse.up(); await wait(60);
  out.dragPaints = (await state()).pattern.snare.map(Number).join('') === '0011111000000000' && await word() === 'clear';

  // keyboard: one tab stop, arrows move, Enter presses
  await ev(() => document.querySelector('[data-key="kick-0"]').focus());
  await page.keyboard.press('ArrowRight'); const f1 = await ev(() => document.activeElement.dataset.key);
  await page.keyboard.press('Enter'); await wait(80);
  s = await state();
  out.keyboard = f1 === 'kick-1' && s.pattern.kick[1] === true && await ev(() => document.querySelectorAll('.beat-key[tabindex="0"]').length === 1);

  // idle: no frames drawn while nothing moves
  await page.mouse.move(5, 5); await wait(2500);
  const frames = () => ev(async () => (await import('/assets/js/beat-pad.js')).beatPad.pad.renderer.info.render.frame);
  const n0 = await frames(); await wait(700); out.restsWhenIdle = (await frames()) === n0;

  // the sounds, rendered offline: each voice audible, the full mix never clips
  out.info.audio = await ev(async () => {
    const { makeKit } = await import('/assets/js/beat-audio.js'), { defaultPattern, stepSeconds, TRACKS } = await import('/assets/js/beat-math.js');
    const render = async list => {
      const ctx = new OfflineAudioContext(1, 44100 * 2, 44100), kit = makeKit(ctx, ctx.destination);
      for (const [t, at, step] of list) kit.hit(t, at, step);
      const d = (await ctx.startRendering()).getChannelData(0); let peak = 0, sum = 0;
      for (const v of d) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
      return { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4) };
    };
    const o = {}, p = defaultPattern();
    for (const t of TRACKS) o[t] = await render([[t, 0.05, 0]]);
    o.mix = await render(TRACKS.flatMap(t => p[t].flatMap((on, i) => (on ? [[t, 0.05 + i * stepSeconds(140), i]] : []))));
    o.all = await render(TRACKS.flatMap(t => p[t].map((_, i) => [t, 0.05 + i * stepSeconds(180), i])));
    return o;
  });
  const a = out.info.audio;
  out.audible = ['kick', 'snare', 'hat', 'bass'].every(t => a[t].peak > 0.04 && a[t].peak < 1);
  out.noClipping = a.mix.peak < 1 && a.all.peak < 1;

  await page.setViewportSize({ width: 390, height: 844 }); await open();
  out.overflow390 = await ev(() => document.documentElement.scrollWidth <= innerWidth);
  const k = await spot('kick-4'); out.info.phonePad = { w: +k.w.toFixed(1), h: +k.h.toFixed(1) };
  out.phonePadBigEnough = k.w >= 32 && k.h >= 36;
  await page.screenshot({ path: 'beat-phone.png' });

  // reduced motion: playing still lights the pads, but the pads hold still
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 1440, height: 900 }); await open();
  await click('play'); await wait(700);
  out.reducedStill = await ev(async () => { const { beatPad: b } = await import('/assets/js/beat-pad.js'); return b.seq.playing && b.pad.pads.every(t => t.v === 0) && !!document.querySelector('.beat-key[data-now]'); });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  out.errors = errors.slice();

  // no WebGL for the pad: the flat buttons work
  await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...x) { return /webgl/.test(t) ? null : g.call(this, t, ...x); }; });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(url);
  await ev(() => document.querySelector('.beat').scrollIntoView({ block: 'end', behavior: 'instant' }));
  await page.waitForFunction(() => document.querySelector('#beat').dataset.beat === 'flat', null, { timeout: 9000 }); await wait(400);
  await page.click('[data-key="kick-1"]'); out.flatWorks = (await state()).pattern.kick[1];
  await page.screenshot({ path: 'beat-flat.png' });
  return out;
}
