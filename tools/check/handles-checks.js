// Stage 3a browser checks: drag handles and the measurement overlay.
// playwright-cli run-code "$(cat tools/check/handles-checks.js)" with the server on :4000, fresh browser session.
// Every value in the returned object should be true (or an empty array for the *Errors entries).
async page => {
  const out = {}, errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  const url = 'http://127.0.0.1:4000/';
  const wait = ms => page.waitForTimeout(ms);
  const ev = (f, a) => page.evaluate(f, a);
  const waitLive = () => page.waitForFunction(() => document.documentElement.dataset.skull === 'live', null, { timeout: 15000 });
  const waitOverlay = () => page.waitForSelector('.skull-overlay .skull-handle[data-handle="jaw"]', { state: 'attached', timeout: 10000 });
  const pose = () => ev(async () => {
    const api = await (await import('/assets/js/hero.js')).skullReady;
    return { jaw: api.jaw.rotation.x, ul: api.fangScale('upperL'), yaw: api.head.rotation.y };
  });
  const opacity = () => ev(() => +getComputedStyle(document.querySelector('.skull-overlay')).opacity);
  // the fade is 250 ms, but software WebGL runs at about 10 fps, so wait for it rather than a fixed time
  const fadesIn = () => page.waitForFunction(() => +getComputedStyle(document.querySelector('.skull-overlay')).opacity > 0.9, null, { timeout: 3000 }).then(() => true, () => false);
  const box = sel => ev(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  const text = sel => ev(s => document.querySelector(s).textContent, sel);
  const drag = async (sel, dx, dy) => {
    const b = await box(sel);
    await page.mouse.move(b.x, b.y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + dx * i / 8, b.y + dy * i / 8);
    await page.mouse.up(); await wait(400);
  };

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(url); await waitLive(); await waitOverlay(); await wait(800);

  out.api = await ev(async () => {
    const api = await (await import('/assets/js/hero.js')).skullReady;
    const a = api.anchors();
    return ['anchors', 'fangLength', 'fangScale', 'setFangScale'].every(k => typeof api[k] === 'function')
      && ['centre', 'crown', 'chin', 'hinge'].every(k => Number.isFinite(a[k].x) && Number.isFinite(a[k].y))
      && Object.keys(a.fangs).length === 4;
  });
  await page.mouse.move(5, 5); await wait(500);
  out.hiddenAtRest = (await opacity()) < 0.05 && await ev(() => document.querySelector('.skull-reset').hidden);
  const stage = await box('.skull-view');
  await page.mouse.move(stage.x, stage.y);
  out.hoverShows = await fadesIn();
  await page.mouse.move(5, 5); await wait(1200);
  // keyboard focus (Tab away and back, so :focus-visible matches as it would for a real keyboard user)
  await ev(() => document.querySelector('.skull-handle[data-handle="jaw"]').focus());
  await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
  out.focusShows = (await opacity()) < 0.9 && await fadesIn();
  await ev(() => document.activeElement.blur());
  out.handlesInsideView = await ev(() => {
    const v = document.querySelector('.skull-view').getBoundingClientRect();
    return [...document.querySelectorAll('.skull-handle')].every(h => {
      const r = h.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return r.width > 43.9 && r.height > 43.9 && x >= v.left && x <= v.right && y >= v.top && y <= v.bottom;
    });
  });
  // every handle is the thing under its own centre, so a press there grabs that handle and not a neighbour
  out.handlesOnTop = await ev(() => [...document.querySelectorAll('.skull-handle')].every(h => {
    const r = h.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === h;
  }));

  // jaw: drag down opens, readout changes, release keeps it
  const p0 = await pose(), t0 = await text('.skull-callout[data-for="jaw"]');
  await drag('.skull-handle[data-handle="jaw"]', 0, 60);
  const p1 = await pose(); await wait(800);
  out.jawDrag = p1.jaw > p0.jaw + 0.1 && (await text('.skull-callout[data-for="jaw"]')) !== t0;
  out.jawStays = Math.abs((await pose()).jaw - p1.jaw) < 1e-6;
  out.resetShown = await ev(() => !document.querySelector('.skull-reset').hidden);
  out.resetClear = await ev(() => {
    const b = document.querySelector('.skull-reset').getBoundingClientRect();
    return [...document.querySelectorAll('.skull-handle')].every(h => {
      const r = h.getBoundingClientRect();
      return r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom;
    });
  });
  await page.mouse.move(5, 5); await wait(500);
  out.posedStaysVisible = (await opacity()) > 0.9;

  // fang: dragging the upper left tip away from the gum lengthens it
  const tipDir = await ev(async () => {
    const a = (await (await import('/assets/js/hero.js')).skullReady).anchors().fangs.upperL;
    const dx = a.tip.x - a.gum.x, dy = a.tip.y - a.gum.y, l = Math.hypot(dx, dy);
    return { x: dx / l, y: dy / l };
  });
  await drag('.skull-handle[data-handle="upperL"]', tipDir.x * 20, tipDir.y * 20);
  out.fangDrag = (await pose()).ul > 1.2 && /mm$/.test(await text('.skull-callout[data-for="upperL"]'));

  // head: once dragged, the cursor no longer turns it
  await drag('.skull-handle[data-handle="head"]', 80, 0); await wait(1200);
  const h1 = (await pose()).yaw;
  await page.mouse.move(5, 450); await wait(1200);
  out.headHold = Math.abs((await pose()).yaw - h1) < 0.01;

  // reset: everything back, follow resumes, reset hidden
  await ev(() => document.querySelector('.skull-reset').click()); await wait(300);
  const pr = await pose();
  out.reset = Math.abs(pr.jaw - 0.24) < 1e-6 && Math.abs(pr.ul - 1) < 1e-6 && await ev(() => document.querySelector('.skull-reset').hidden);
  await page.mouse.move(5, 450); await wait(1500); const f1 = (await pose()).yaw;
  await page.mouse.move(1435, 450); await wait(1500);
  out.followResumes = (await pose()).yaw - f1 > 0.3;

  // keyboard
  await ev(() => document.querySelector('.skull-handle[data-handle="jaw"]').focus());
  const k0 = (await pose()).jaw;
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); // Up opens the jaw
  const k1 = (await pose()).jaw;
  await page.keyboard.press('Home');
  out.keys = Math.abs(k1 - k0 - 4 * Math.PI / 180) < 1e-3 && Math.abs((await pose()).jaw - 0.24) < 1e-6
    && await ev(() => /^jaw /.test(document.querySelector('.skull-handle[data-handle="jaw"]').getAttribute('aria-valuetext')));
  await ev(() => document.activeElement.blur());

  // resize while posed: handles follow the skull
  await drag('.skull-handle[data-handle="jaw"]', 0, 40);
  await page.setViewportSize({ width: 390, height: 844 }); await wait(800);
  await ev(() => document.querySelector('#skull-stage').scrollIntoView({ behavior: 'instant' })); await wait(500);
  out.resizePosed = await ev(async () => {
    const a = (await (await import('/assets/js/hero.js')).skullReady).anchors();
    const want = (await import('/assets/js/handle-math.js')).layoutHandles(a, a.w, a.h).jaw.handle;
    const h = document.querySelector('.skull-handle[data-handle="jaw"]').getBoundingClientRect();
    const v = document.querySelector('.skull-view').getBoundingClientRect();
    return Math.hypot(h.x + h.width / 2 - (v.left + want.x), h.y + h.height / 2 - (v.top + want.y)) < 2;
  });
  out.overflow390 = await ev(() => document.documentElement.scrollWidth <= innerWidth);
  await page.screenshot({ path: 'h-phone.png' });

  // touch: a vertical swipe on the stage, off the handles, still scrolls the page
  out.touchScroll = await ev(() => getComputedStyle(document.querySelector('#skull-stage')).touchAction === 'pan-y'
    && [...document.querySelectorAll('.skull-handle')].every(h => getComputedStyle(h).touchAction === 'none')
    && getComputedStyle(document.querySelector('.skull-overlay')).pointerEvents === 'none');
  await page.setViewportSize({ width: 1440, height: 900 }); await wait(600);

  // context loss while posed: overlay goes, the still comes back
  await ev(async () => (await (await import('/assets/js/hero.js')).skullReady).renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
  await wait(800);
  out.ctxlossPosed = await ev(() => document.documentElement.dataset.skull === 'still' && !document.querySelector('.skull-overlay'));
  out.consoleErrors = errors.slice();

  // reduced motion: a key step applies at once and redraws one frame
  errors.length = 0;
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto(url); await waitLive(); await waitOverlay(); await wait(500);
  const frames = () => ev(async () => (await (await import('/assets/js/hero.js')).skullReady).renderer.info.render.frame);
  await ev(() => document.querySelector('.skull-handle[data-handle="head"]').focus());
  const r0 = await frames(), y0 = (await pose()).yaw;
  await page.keyboard.press('ArrowRight'); await wait(300);
  const y1 = (await pose()).yaw;
  out.reducedStep = (await frames()) > r0 && Math.abs(y1 - y0 - 5 * Math.PI / 180) < 1e-3;
  await wait(600);
  out.reducedHolds = Math.abs((await pose()).yaw - y1) < 1e-6;
  out.reducedErrors = errors.slice();

  // resize while unposed and hidden: the callouts must not keep their wide-screen places and widen the page
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(url); await waitLive(); await waitOverlay(); await page.mouse.move(5, 5); await wait(800);
  await page.setViewportSize({ width: 390, height: 844 }); await wait(1500);
  out.overflowHidden390 = await ev(() => document.documentElement.scrollWidth <= innerWidth);
  await page.setViewportSize({ width: 1440, height: 900 }); await wait(600);

  // no skull, no overlay
  await page.route('**/skull.glb', r => r.abort()); await page.goto(url); await wait(4000);
  out.noSkullNoOverlay = await ev(() => !document.querySelector('.skull-overlay'));
  await page.unroute('**/skull.glb');
  return out;
}
