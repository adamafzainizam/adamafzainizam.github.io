// Stage 3b browser checks: the expression picker.
// playwright-cli run-code "$(cat tools/check/expressions-checks.js)" with the server on :4000, fresh browser session.
// Every value in the returned object should be true (or an empty array for errors).
async page => {
  const out = {}, errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  const url = 'http://127.0.0.1:4000/';
  const wait = ms => page.waitForTimeout(ms);
  const ev = (f, a) => page.evaluate(f, a);
  const live = () => page.waitForFunction(() => document.documentElement.dataset.skull === 'live', null, { timeout: 15000 });
  const label = () => ev(() => document.querySelector('.skull-view').getAttribute('aria-label'));
  const checked = () => ev(() => document.querySelector('.skull-faces input:checked').value);
  const click = v => page.click(`.skull-faces label:has(input[value="${v}"])`);
  // fraction of pixels that differ between two renders, measured with the head held still
  const shot = () => ev(async () => {
    const api = await (await import('/assets/js/hero.js')).skullReady;
    api.setRotation(0, 0);
    const b = await createImageBitmap(await api.toImage({ width: 480, height: 600 }));
    const x = new OffscreenCanvas(480, 600).getContext('2d'); x.drawImage(b, 0, 0);
    const d = x.getImageData(0, 0, 480, 600).data, on = [];
    for (let i = 3; i < d.length; i += 4) on.push(d[i - 2] >> 5);
    return on.join('');
  });
  const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n / a.length; };

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(url); await live(); await wait(800);
  out.angryByDefault = (await checked()) === 'angry' && /angry brow$/.test(await label());
  const angry = await shot();
  const seen = { angry };
  for (const v of ['neutral', 'sad', 'confused', 'suspicious']) { await click(v); await wait(2500); seen[v] = await shot(); }
  out.labelFollows = /suspicious$/.test(await label());
  const names = Object.keys(seen);
  out.allDiffer = names.every((a, i) => names.slice(i + 1).every(b => diff(seen[a], seen[b]) > 0.001)); // of the whole canvas; the same face twice gives 0
  await click('angry'); await wait(2500);
  out.angryComesBack = diff(angry, await shot()) === 0;
  // the picker is not part of the pose: no reset button
  out.notAPose = await ev(() => document.querySelector('.skull-reset')?.hidden === true);
  // reset puts the face back too
  await click('sad');
  await ev(() => document.querySelector('.skull-handle[data-handle="jaw"]').focus());
  await page.keyboard.press('ArrowUp'); await wait(300);
  await page.click('.skull-reset'); await wait(2500);
  out.resetFace = (await checked()) === 'angry' && /angry brow$/.test(await label()) && diff(angry, await shot()) === 0;
  await ev(() => document.querySelector('.skull-faces input:checked').focus());
  await page.keyboard.press('ArrowRight');
  out.keys = (await checked()) === 'neutral';
  for (const w of [1440, 1100, 900, 390]) {
    await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 }); await wait(600);
    out['fits' + w] = await ev(() => {
      const r = s => document.querySelector(s).getBoundingClientRect();
      const p = r('.skull-faces'), v = r('.skull-view'), c = r('.skull-credit');
      const clear = p.right <= c.left || p.bottom <= c.top;
      return document.documentElement.scrollWidth <= innerWidth && p.top >= v.bottom && clear;
    });
  }
  out.touchSize = await ev(() => [...document.querySelectorAll('.skull-faces label')].every(l => { const r = l.getBoundingClientRect(); return r.height >= 44 && r.width >= 44; }));

  // a sideways touch that starts on the picker is not a head turn; the same one on the skull is
  const swipe = async sel => {
    await wait(4000); // the head is back to its slow idle sway
    return ev(async sel => {
      const api = await (await import('/assets/js/hero.js')).skullReady, el = document.querySelector(sel);
      const y0 = api.head.rotation.y, r = el.getBoundingClientRect(), y = r.y + 10;
      const send = (type, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', pointerId: 9, clientX: x, clientY: y }));
      send('pointerdown', r.x + 5); for (let x = 20; x <= 160; x += 20) send('pointermove', r.x + x);
      await new Promise(s => setTimeout(s, 800));
      const moved = Math.abs(api.head.rotation.y - y0); send('pointerup', r.x + 160);
      return moved;
    }, sel);
  };
  out.pickerTouchNoTurn = (await swipe('.skull-faces label')) < 0.2;
  out.skullTouchTurns = (await swipe('.skull-view')) > 0.4;
  await click('sad');
  await ev(async () => (await (await import('/assets/js/hero.js')).skullReady).renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
  await wait(800);
  out.stillSaysAngry = /angry brow$/.test(await label());

  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url); await live(); await wait(600);
  const r0 = await shot(); await click('sad'); await wait(200);
  out.reducedAtOnce = diff(r0, await shot()) > 0.002;
  out.errors = errors.slice();

  await page.route('**/skull.glb', r => r.abort()); await page.goto(url); await wait(4000);
  out.noSkullNoPicker = await ev(() => getComputedStyle(document.querySelector('.skull-faces')).display === 'none');
  await page.unroute('**/skull.glb');
  return out;
}
