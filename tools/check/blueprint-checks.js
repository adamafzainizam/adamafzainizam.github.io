// Stage 7 browser checks: blueprint mode.
// playwright-cli open --config=tools/check/gpu.json, then run-code "$(cat tools/check/blueprint-checks.js)" with the server on :4000.
// Every value in the returned object should be true (errors empty); `info` is for reading.
async page => {
  const out = { info: {} }, errors = [];
  page.on('console', m => { if (/error|warning/.test(m.type())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  const url = 'http://127.0.0.1:4000/', wait = ms => page.waitForTimeout(ms), ev = (f, a) => page.evaluate(f, a);
  const live = () => page.waitForFunction(() => document.documentElement.dataset.skull === 'live', null, { timeout: 15000 });
  const open = async (w = 1440, h = 900) => { await page.setViewportSize({ width: w, height: h }); await page.goto(url); await live(); await wait(700); };
  const flip = async () => { await page.click('.look'); await page.waitForFunction(() => !document.documentElement.dataset.turning); await wait(250); };
  const look = () => ev(() => [document.documentElement.dataset.look ?? 'chrome', document.documentElement.hasAttribute('data-drawing')].join());
  // how much ink is on the canvas, in thirds that hold the plan, the front and the side view; and a hash of it all
  const ink = () => ev(async () => {
    const api = await (await import('/assets/js/hero.js')).skullReady;
    const c = document.createElement('canvas'), src = api.renderer.domElement; c.width = src.width; c.height = src.height;
    window.redrawInk?.(); const x = c.getContext('2d'); x.drawImage(src, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; const box = [0, 0, 0]; let hash = 0;
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) { const a = d[(j * c.width + i) * 4 + 3]; if (!a) continue; hash = (hash * 31 + a + i * 7 + j) >>> 0; box[j < c.height * 0.42 ? 0 : i < c.width * 0.46 ? 1 : 2]++; }
    return { box, hash };
  });
  const armInk = () => ev(async () => { // redraw on demand: a resize clears the drawing's memory of what it last drew
    const api = await (await import('/assets/js/hero.js')).skullReady, v = document.querySelector('.skull-view').getBoundingClientRect();
    window.redrawInk = () => { api.resize(v.width - 1, v.height); api.render(); api.resize(v.width, v.height); api.render(); };
  });
  const jaw = () => ev(async () => (await (await import('/assets/js/hero.js')).skullReady).jaw.rotation.x);
  const sizes = () => ev(() => [...document.querySelectorAll('.bp-lines text')].map(t => t.textContent).join());

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open();
  out.startsInChrome = await look() === 'chrome,false' && await ev(() => !performance.getEntriesByType('resource').some(e => /blueprint-skull|skull-drawing/.test(e.name)));
  const page0 = await ev(() => document.documentElement.scrollHeight);
  await flip(); await armInk();
  out.turnsBlue = await look() === 'blueprint,true' && await ev(() => getComputedStyle(document.documentElement).backgroundColor === 'rgb(16, 48, 95)' && document.querySelector('.look').textContent === 'chrome');
  out.nothingMoves = await ev(() => document.documentElement.scrollHeight) === page0;
  const a = await ink(); out.info.ink = a.box; out.threeViews = a.box.every(n => n > 900);
  out.sizes = await sizes(); out.info.sizes = out.sizes; out.sizes = /^\d{3},\d{3},\d{3}$/.test(out.sizes);
  out.labelled = await ev(() => /^a drawing of a skull/.test(document.querySelector('.skull-view').getAttribute('aria-label')));
  // the page's own sizes are true
  out.trueSizes = await ev(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('h1.name')); return document.querySelector('.hero-copy .bp-dim text').textContent === `${Math.round(r.getBoundingClientRect().width)} px`; });
  // idle: the cursor moves, the drawing doesn't get drawn again
  const frames = () => ev(async () => (await (await import('/assets/js/hero.js')).skullReady).renderer.info.render.frame);
  const f0 = await frames(); await page.mouse.move(200, 500); await wait(300); await page.mouse.move(900, 300); await wait(500); out.restsWhenIdle = await frames() === f0;

  // the jaw, by mouse, by keys, and back with reset
  const spot = () => ev(() => { const r = document.querySelector('.bp-sheet .skull-handle').getBoundingClientRect(); return { x: r.x + 22, y: r.y + 22, top: document.elementFromPoint(r.x + 22, r.y + 22)?.closest('.bp-sheet') !== null }; });
  const before = await sizes(), from = await spot();
  await page.focus('.bp-sheet .skull-handle'); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowUp'); await wait(150);
  const open12 = await jaw(), to = await spot(); // where the chin is at 12 degrees: dragging it there must give 12 degrees
  await page.keyboard.press('Home'); await wait(150);
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 6 }); await page.mouse.up(); await wait(200);
  out.jawDrags = from.top && open12 > 0.4 && Math.abs(await jaw() - open12) < 0.02 && await sizes() !== before; out.info.jawSizes = await sizes();
  const j0 = await jaw(); await page.keyboard.press('ArrowUp'); await wait(100); out.jawKeys = await jaw() > j0;
  out.resetInCorner = await ev(() => { const b = document.querySelector('.skull-reset').getBoundingClientRect(), v = document.querySelector('.skull-view').getBoundingClientRect(); return b.width > 0 && b.left > v.left + v.width / 2 && b.right <= v.right + 1 && b.top > v.top; });
  await page.screenshot({ path: 'blueprint-jaw.png' });
  await page.click('.skull-reset'); await wait(200); out.resets = Math.abs(await jaw() - 0.24) < 1e-6 && await sizes() === before && await ev(() => document.activeElement === document.querySelector('.bp-sheet .skull-handle'));

  // expressions redraw it
  await page.click('.skull-faces input[value="sad"]'); await wait(1500); const sad = await ink();
  out.facesRedraw = sad.hash !== a.hash && await ev(() => /^a drawing.*sad/.test(document.querySelector('.skull-view').getAttribute('aria-label')));
  await page.click('.skull-faces input[value="angry"]'); await wait(1500);

  // and back: the chrome skull is where it was
  await flip();
  out.backToChrome = await look() === 'chrome,false' && await ev(() => getComputedStyle(document.querySelector('.skull-canvas')).opacity === '1' && getComputedStyle(document.querySelector('.bp-sheet')).display === 'none' && /^a chrome skull/.test(document.querySelector('.skull-view').getAttribute('aria-label')) && document.querySelector('meta[name=theme-color]').content === '#06080d');
  const f1 = await frames(); await wait(400); out.chromeMovesAgain = await frames() > f1;
  // turned around twice in a hurry: ends in a whole state
  await ev(() => { const b = document.querySelector('.look'); b.click(); b.click(); b.click(); }); await wait(1800);
  out.hurry = await ev(() => { const h = document.documentElement; return (h.dataset.look === 'blueprint') === h.hasAttribute('data-drawing') && !h.dataset.turning; });

  // lost graphics while drawn: the still takes over
  if (await look() !== 'blueprint,true') await flip();
  await ev(async () => (await (await import('/assets/js/hero.js')).skullReady).renderer.getContext().getExtension('WEBGL_lose_context').loseContext()); await wait(600);
  out.lostFallsBack = await ev(() => /skull-drawing/.test(getComputedStyle(document.querySelector('.skull-view')).backgroundImage) && getComputedStyle(document.querySelector('.bp-sheet')).display === 'none');
  await flip(); out.lostThenChrome = await ev(() => getComputedStyle(document.querySelector('.skull-still')).opacity === '1');

  // small screens: no sideways scroll, a header that fits, the whole drawing on screen
  for (const w of [390, 320]) {
    await open(w, 800);
    const fits = () => ev(() => { const x = [...document.querySelectorAll('.site-header :is(.brand, .look, .nav-cta)')].map(e => e.getBoundingClientRect()); return document.documentElement.scrollWidth <= Math.max(innerWidth, 322) && x[0].right <= x[1].left && x[1].right <= x[2].left && x[2].right <= innerWidth; });
    const plain = await fits(), h = await ev(() => document.documentElement.scrollHeight); await flip();
    out[`fits${w}`] = plain && await fits() && Math.abs(await ev(() => document.documentElement.scrollHeight) - h) <= 4;
    out[`handle${w}`] = await ev(() => { const s = document.querySelector('.bp-sheet').getBoundingClientRect(), d = [...document.querySelectorAll('.bp-lines path')].map(p => p.getBoundingClientRect()); return d.every(r => r.left >= s.left - 1 && r.right <= s.right + 1 && r.bottom <= s.bottom + 1); });
  }

  // reduced motion: at once, and pressed before the skull is up
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(url, { waitUntil: 'commit' });
  await page.waitForSelector('.look');
  await ev(() => { window.turned = false; new MutationObserver(() => { window.turned = true; }).observe(document.documentElement, { attributeFilter: ['data-turning'] }); });
  await page.click('.look'); await page.waitForFunction(() => document.documentElement.dataset.look === 'blueprint');
  out.atOnce = await ev(() => !window.turned);
  await live(); await page.waitForFunction(() => document.documentElement.hasAttribute('data-drawing'), null, { timeout: 5000 }); await wait(300); await armInk();
  out.pressedEarly = (await ink()).box.every(n => n > 900);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  out.errors = errors.slice();

  await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...x) { return /webgl/.test(t) ? null : g.call(this, t, ...x); }; });
  await page.goto(url); await page.waitForFunction(() => document.documentElement.dataset.skull === 'still'); await flip();
  out.noWebGL = await ev(() => /skull-drawing/.test(getComputedStyle(document.querySelector('.skull-view')).backgroundImage) && !document.querySelector('.bp-sheet'));
  return out;
}
