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
  // over only once the look has changed and the wipe has ended
  const settled = was => page.waitForFunction(w => { const d = document.documentElement.dataset; return (d.look ?? '') !== w && !d.turning; }, was, { timeout: 8000 });
  const flip = async () => { const was = await ev(() => document.documentElement.dataset.look ?? ''); await page.click('.look'); await settled(was); await wait(250); };
  const look = () => ev(() => [document.documentElement.dataset.look ?? 'chrome', document.documentElement.hasAttribute('data-drawing')].join());
  // how much white ink a visitor sees, from a screenshot, in thirds that hold the plan, the front and the side view; and a hash of it all
  const ink = async () => {
    const shot = (await page.locator('.skull-view').screenshot()).toString('base64');
    return ev(async b64 => {
      const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data, box = [0, 0, 0]; let hash = 0;
      for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) { const o = (j * c.width + i) * 4; if (d[o] < 130 || d[o + 1] < 130) continue; hash = (hash * 31 + d[o] + i * 7 + j) >>> 0; box[j < c.height * 0.42 ? 0 : i < c.width * 0.46 ? 1 : 2]++; }
      return { box, hash };
    }, shot);
  };
  const jaw = () => ev(async () => (await (await import('/assets/js/hero.js')).skullReady).jaw.rotation.x);
  const sizes = () => ev(() => [...document.querySelectorAll('.bp-lines text')].map(t => t.textContent).join());

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open();
  out.startsInChrome = await look() === 'chrome,false' && await ev(() => !performance.getEntriesByType('resource').some(e => /blueprint-skull|skull-drawing/.test(e.name)));
  const page0 = await ev(() => document.documentElement.scrollHeight);
  await flip();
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
  // closing it, far past the hinge and back: it stays shut, then follows again
  await page.keyboard.press('Home'); await wait(150);
  const c0 = await spot(), shut = []; await page.mouse.move(c0.x, c0.y); await page.mouse.down();
  for (let dy = 20; dy <= 260; dy += 20) { await page.mouse.move(c0.x, c0.y - dy); await wait(40); shut.push(await jaw()); }
  await page.mouse.move(c0.x, c0.y, { steps: 12 }); await wait(100); const back = await jaw(); await page.mouse.up();
  out.jawStaysShut = shut.every((r, i) => !i || r <= shut[i - 1] + 1e-6) && Math.abs(back - 0.24) < 0.02; out.info.shut = shut.map(r => +r.toFixed(2)).join();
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
    { const h = await spot(); out[`handle${w}`] = h.top && h.x >= 22 && h.x <= w - 22; }
    out[`drawing${w}`] = await ev(() => { const s = document.querySelector('.bp-sheet').getBoundingClientRect(), d = [...document.querySelectorAll('.bp-lines path')].map(p => p.getBoundingClientRect()); return d.every(r => r.left >= s.left - 1 && r.right <= s.right + 1 && r.bottom <= s.bottom + 1); });
  }

  // the change of look moves nothing at in-between widths either (the email wraps at the same ones)
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(); const moved = [];
  for (const w of [600, 768, 900, 1024, 1100, 1200, 1220, 1240, 1250, 1280, 1320, 1366, 1536, 1920]) {
    await page.setViewportSize({ width: w, height: 900 }); await wait(150);
    const h = () => ev(() => document.documentElement.scrollHeight), was = await h(); await flip(); const d = await h() - was; await flip();
    if (Math.abs(d) > 8) moved.push(`${w}: ${d}`);
  }
  out.nothingMovesAnywhere = !moved.length; out.info.moved = moved;

  // pointing at a screenshot shows the real one
  await open(); await flip();
  out.realShots = await ev(() => [...document.querySelectorAll('#work .card')].length > 0); out.info.shots = [];
  for (const id of ['p-draftdrill', 'p-ohrin']) {
    await page.locator(`#${id} .panel-shot`).scrollIntoViewIfNeeded(); await wait(500); await page.locator(`#${id} .panel-shot`).hover(); await wait(700);
    const f = await ev(i => { const c = getComputedStyle(document.querySelector(`#${i} .win-body img`)); return `${c.filter} ${c.mixBlendMode}`; }, id);
    out.info.shots.push(f); out.realShots &&= f === 'none normal';
  }

  // the drawing stays sharp where the chrome skull gave up detail, and chrome gets its own detail back
  await open();
  out.sharp = await ev(async () => {
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
    const api = await (await import('/assets/js/hero.js')).skullReady, b = document.querySelector('.look'), pr = () => api.renderer.getPixelRatio(), t = ms => new Promise(r => setTimeout(r, ms));
    while (api.lowerQuality()); const low = pr(); b.click(); await t(900); const drawn = pr(); b.click(); await t(400);
    return low === 0.6 && drawn === 1.5 && pr() === 0.6;
  });

  // pointing at the button only downloads; the drawing is built on the click
  await open(); await page.hover('.look'); await wait(600);
  out.hoverIsCheap = await ev(() => !document.querySelector('.bp-sheet') && performance.getEntriesByType('resource').some(e => /blueprint-skull/.test(e.name)));

  // a slow download: the page changes anyway, and the drawing follows
  let release; const gate = new Promise(r => { release = r; });
  await page.route('**/blueprint-skull.js', async r => { await gate; await r.continue(); });
  await open(); await page.click('.look'); await wait(1000);
  out.slowStillTurns = await look() === 'blueprint,false'; release();
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-drawing'), null, { timeout: 5000 }).catch(() => {}); await wait(200);
  out.slowThenDraws = await look() === 'blueprint,true' && (await ink()).box.every(n => n > 900);
  await page.unroute('**/blueprint-skull.js');

  // a failed download: the still, nothing drawn under it, and chrome comes back whole; the next click tries again
  const known = errors.length;
  await page.emulateMedia({ reducedMotion: 'no-preference' }); // so the chrome skull would be moving
  await page.route('**/blueprint-skull.js', r => r.abort());
  await open(); await flip();
  const g0 = await frames(); await wait(400);
  out.failedShowsStill = await look() === 'blueprint,false' && await frames() === g0;
  await page.unroute('**/blueprint-skull.js'); await flip();
  const g1 = await frames(); await page.mouse.move(300, 300); await wait(400); out.failedThenChrome = await look() === 'chrome,false' && await frames() > g1;
  await flip(); out.failedThenRetries = await look() === 'blueprint,true';
  errors.splice(known); // the blocked file's own errors

  // the label names what is on screen when the graphics are lost, in both looks
  const lose = async () => { await ev(async () => (await (await import('/assets/js/hero.js')).skullReady).renderer.getContext().getExtension('WEBGL_lose_context').loseContext()); await wait(500); };
  const says = () => ev(() => document.querySelector('.skull-view').getAttribute('aria-label'));
  await lose(); const l1 = await says(); await flip(); const l2 = await says();
  out.lostLabels = /^a drawing.*an angry brow$/.test(l1) && /^a chrome skull.*an angry brow$/.test(l2);

  // forced colours, light: white lines keep their dark paper
  await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active', colorScheme: 'light' }); await open(); await flip();
  out.forcedColours = await ev(() => getComputedStyle(document.querySelector('.skull-view')).backgroundColor === 'rgb(16, 48, 95)');
  await page.emulateMedia({ forcedColors: 'none', colorScheme: 'dark' });

  // reduced motion: at once, and pressed before the skull is up
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(url, { waitUntil: 'commit' });
  await page.waitForSelector('.look');
  await ev(() => { window.turned = false; new MutationObserver(() => { window.turned = true; }).observe(document.documentElement, { attributeFilter: ['data-turning'] }); });
  await page.click('.look'); await page.waitForFunction(() => document.documentElement.dataset.look === 'blueprint');
  out.atOnce = await ev(() => !window.turned);
  await live(); await page.waitForFunction(() => document.documentElement.hasAttribute('data-drawing'), null, { timeout: 5000 }); await wait(300);
  out.pressedEarly = (await ink()).box.every(n => n > 900);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  out.errors = errors.slice();

  await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...x) { return /webgl/.test(t) ? null : g.call(this, t, ...x); }; });
  await page.goto(url); await page.waitForFunction(() => document.documentElement.dataset.skull === 'still'); await flip();
  out.noWebGL = await ev(() => /skull-drawing/.test(getComputedStyle(document.querySelector('.skull-view')).backgroundImage) && !document.querySelector('.bp-sheet'));
  return out;
}
