async page => {
  const out = {}, errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  const url = 'http://127.0.0.1:4000/';
  const wait = ms => page.waitForTimeout(ms);
  const ev = (f, a) => page.evaluate(f, a);
  const waitLive = () => page.waitForFunction(() => document.documentElement.dataset.skull === 'live', null, { timeout: 15000 });
  const rotY = () => ev(async () => (await (await import('/assets/js/hero.js')).skullReady).head.rotation.y);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(url); await waitLive(); await wait(1500);
  out.live = await ev(() => getComputedStyle(document.querySelector('img.skull-still')).opacity === '0');
  out.lazy = await ev(() => { const l = performance.getEntriesByType('navigation')[0].loadEventEnd; const e = performance.getEntriesByType('resource').filter(e => /three\.core|skull\.glb|skull\.js/.test(e.name)); return e.length >= 3 && e.every(e => e.startTime >= l); });
  await page.mouse.move(5, 450); await wait(1500); const a = await rotY();
  await page.mouse.move(1435, 450); await wait(1500); const b = await rotY();
  out.follow = b - a > 0.5; out.followDelta = +(b - a).toFixed(2);
  await page.mouse.move(1100, 420); await wait(900);
  await page.screenshot({ path: 'v-lens.png' });
  await wait(3500); const c = await rotY(); await wait(500); out.idle = Math.abs(await rotY() - c) > 0.001;
  const frames = () => ev(async () => (await (await import('/assets/js/hero.js')).skullReady).renderer.info.render.frame);
  await ev(() => document.querySelector('#contact').scrollIntoView({ behavior: 'instant' })); await wait(500);
  const f1 = await frames(); await wait(1000); out.pause = (await frames()) === f1;
  await ev(() => scrollTo({ top: 0, behavior: 'instant' })); await wait(300);
  await page.mouse.move(5, 5);
  // touch
  const drag = (dx, dy) => ev(([dx, dy]) => { const s = document.querySelector('#skull-stage .skull-view'), r = s.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const f = (t, i) => s.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: 'touch', pointerId: 7, clientX: x + dx * i, clientY: y + dy * i }));
    f('pointerdown', 0); for (let i = 1; i <= 10; i++) f('pointermove', i / 10); }, [dx, dy]);
  const up = () => ev(() => document.querySelector('#skull-stage').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 7 })));
  await wait(1500); let y0 = await rotY(); await drag(120, 0); await wait(1000); out.touchTurn = (await rotY()) - y0 > 0.3; await up();
  out.touchAction = await ev(() => getComputedStyle(document.querySelector('#skull-stage')).touchAction === 'pan-y');
  // resize
  const fits = () => ev(() => { const c = document.querySelector('.skull-canvas').getBoundingClientRect(), v = document.querySelector('.skull-view').getBoundingClientRect(); return Math.abs(c.width - v.width) <= 1 && Math.abs(c.height - v.height) <= 1 && document.documentElement.scrollWidth <= innerWidth; });
  await page.setViewportSize({ width: 390, height: 844 }); await wait(600); out.resizeSmall = await fits();
  await ev(() => document.querySelector('#skull-stage').scrollIntoView({ behavior: 'instant' })); await wait(800);
  await page.screenshot({ path: 'v-phone.png' });
  await page.setViewportSize({ width: 1440, height: 900 }); await wait(600); out.resizeBig = await fits();
  // reduced motion
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto(url); await waitLive(); await wait(600);
  await page.mouse.move(5, 450); await wait(500); const r1 = await rotY(); await page.mouse.move(1435, 450); await wait(500);
  out.reducedStill = Math.abs(r1 + 0.3) < 1e-6 && Math.abs(await rotY() + 0.3) < 1e-6;
  const box = await ev(() => { const r = document.querySelector('.skull-view').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  const s1 = await page.screenshot({ clip: box });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await wait(500);
  out.reducedLens = !s1.equals(await page.screenshot({ clip: box }));
  out.consoleCleanSoFar = errors.length === 0;
  // context loss
  await ev(async () => (await (await import('/assets/js/hero.js')).skullReady).renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
  await wait(800);
  out.ctxloss = await ev(() => document.documentElement.dataset.skull === 'still' && getComputedStyle(document.querySelector('img.skull-still')).opacity === '1');
  // failed model
  errors.length = 0;
  await page.route('**/skull.glb', r => r.abort()); await page.goto(url); await wait(4000);
  out.noglb = await ev(() => document.documentElement.dataset.skull === 'still' && !document.querySelector('.skull-canvas'));
  out.noglbErrors = errors.slice();
  await page.unroute('**/skull.glb');
  errors.length = 0;
  await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
  await page.goto(url); await wait(3000);
  out.nowebgl = await ev(() => document.documentElement.dataset.skull === 'still');
  out.nowebglErrors = errors.slice();
  return out;
}
