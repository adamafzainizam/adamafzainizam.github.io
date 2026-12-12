async page => {
  const out = {}, errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  const U = 'http://127.0.0.1:4000/';
  const wait = ms => page.waitForTimeout(ms), ev = (f, a) => page.evaluate(f, a);
  // Block the model: WebGL in this headless browser is too slow and isn't under test here.
  await page.route('**/skull.glb', r => r.abort());
  const go = async (path = '') => { await page.goto('about:blank'); await page.goto(U + path); await wait(1200); };
  const vis = id => ev(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.bottom > 0 && r.top < innerHeight; }, id);
  const mode = () => ev(() => document.documentElement.dataset.rail);
  const current = () => ev(() => [...document.querySelectorAll('.rail-strip a')].findIndex(a => a.getAttribute('aria-current')));
  const shot = n => page.screenshot({ path: `rail-${n}.png` });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await go();
  out.mode = await mode();
  await page.click('.hero-actions a[href="#work"]'); await wait(1800);
  out.pinned_first = await vis('p-draftdrill') && await current() === 0 && await ev(() => document.getElementById('p-ohrin').getBoundingClientRect().left < innerWidth);
  out.headerGap = await ev(() => Math.round(document.getElementById('work').getBoundingClientRect().top));
  await shot('1');
  const dist = await ev(() => { const t = document.querySelector('.rail-track'); return t.scrollWidth - document.querySelector('.rail-view').clientWidth; });
  await ev(d => scrollBy({ top: d / 3, behavior: 'instant' }), dist); await wait(1200); await shot('2');
  await ev(d => scrollBy({ top: d * 2 / 3, behavior: 'instant' }), dist); await wait(1200);
  out.scroll_end = await vis('p-campus') && await current() === 5; await shot('4');
  out.noGap = await ev(() => Math.abs(document.getElementById('writing').getBoundingClientRect().top - document.querySelector('.pin-spacer').getBoundingClientRect().bottom) <= 1);
  await page.click('.rail-strip a[href="#p-applicable"]'); await wait(1800);
  out.strip = await vis('p-applicable') && await current() === 2; await shot('3');
  await page.click('.nav a[href="#work"]'); await wait(1800);
  const seen = [];
  await page.focus('.rail-strip a[href="#p-draftdrill"]');
  await page.focus('#p-draftdrill .links a');
  let kb = true;
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab'); await wait(700);
    const r = await ev(() => { const a = document.activeElement, p = a.closest('.panel'); if (!p) return null; const r = a.getBoundingClientRect(), q = p.getBoundingClientRect(); return { id: p.id, ok: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && q.left >= -1 && q.right <= innerWidth + 1 }; });
    if (r) { seen.push(r.id); kb = kb && r.ok; }
  }
  out.keyboard = kb && ['p-ohrin', 'p-applicable', 'p-nimana', 'p-prospect', 'p-campus'].every(id => seen.includes(id));
  const fits = () => ev(() => [...document.querySelectorAll('.panel')].map(p => { const c = p.querySelector('.panel-copy'), r = p.getBoundingClientRect(); const over = c.scrollHeight - c.clientHeight; const inside = [...c.children].every(e => { const b = e.getBoundingClientRect(); return b.height > 0 && b.top >= r.top - 1 && b.bottom <= r.bottom + 1; }); return { id: p.id, over, inside }; }).filter(x => x.over > 1 || !x.inside));
  out.fits1440 = await fits();
  await page.setViewportSize({ width: 1366, height: 768 }); await go('#work'); await wait(800);
  out.fits1366 = await fits(); await shot('1366');
  await page.setViewportSize({ width: 1920, height: 1080 }); await go('#work'); await wait(800); await shot('1920');
  out.fits1920 = await fits();
  await page.setViewportSize({ width: 1280, height: 640 }); await go();
  out.short = await mode() !== 'pinned' && await ev(() => !document.querySelector('.pin-spacer'));
  await page.setViewportSize({ width: 1440, height: 900 }); await go();
  await page.setViewportSize({ width: 390, height: 844 }); await wait(900);
  const a = await mode(), cleared = await ev(() => !document.querySelector('.pin-spacer') && getComputedStyle(document.querySelector('.rail-track')).transform === 'none');
  await page.setViewportSize({ width: 1440, height: 900 }); await wait(900);
  out.resize = [a, cleared, await mode(), await ev(() => document.querySelectorAll('.pin-spacer').length)];
  for (const h of ['writing', 'contact']) {
    await go('#' + h); await wait(800);
    out['deeplink_' + h] = await ev(h => { const r = document.querySelector('#' + h + ' h2').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, h);
  }
  await go('#p-campus'); await wait(1000); out.deeplink_panel = await vis('p-campus');
  await page.setViewportSize({ width: 390, height: 844 }); await go();
  out.swipe = await ev(() => { const t = document.querySelector('.rail-track'); return document.documentElement.dataset.rail === 'swipe' && !document.querySelector('.pin-spacer') && t.scrollWidth > t.clientWidth && getComputedStyle(t).scrollSnapType.startsWith('x') && document.documentElement.scrollWidth <= innerWidth; });
  await ev(() => document.getElementById('work').scrollIntoView({ behavior: 'instant' })); await wait(1000); await shot('390');
  await ev(async () => (await import('/assets/js/rail.js')).jumpTo(5)); await wait(1500);
  out.swipe_jump = await vis('p-campus') && await current() === 5;
  const stacked = () => ev(() => { const r = [...document.querySelectorAll('.panel')].map(p => p.getBoundingClientRect()); return r.every((x, i) => Math.abs(x.left - r[0].left) < 1 && (i === 0 || x.top > r[i - 1].top)) && document.documentElement.scrollWidth <= innerWidth; });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 1440, height: 900 }); await go();
  out.reduced = await mode() === 'stacked' && await stacked();
  await ev(() => document.getElementById('work').scrollIntoView({ behavior: 'instant' })); await wait(800); await shot('reduced');
  await page.setViewportSize({ width: 390, height: 844 }); await go(); out.reducedPhone = await stacked();
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/rail.js', r => r.abort()); await go(); out.noRailScript = await stacked();
  await page.unroute('**/rail.js');
  out.errors = [...new Set(errors)];
  return out;
}
