async page => {
  const out = {}, wait = ms => page.waitForTimeout(ms), ev = (f, a) => page.evaluate(f, a);
  await page.route('**/skull.glb', r => r.abort());
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const go = async (p = '') => { await page.goto('about:blank'); await page.goto('http://127.0.0.1:4000/' + p); await wait(1500); };
  const off = () => ev(() => Math.round(scrollY - window.ScrollTrigger.getAll()[0].start));
  const cur = () => ev(() => [...document.querySelectorAll('.rail-strip a')].findIndex(a => a.getAttribute('aria-current')));
  await page.setViewportSize({ width: 1440, height: 900 }); await go('#work');
  await page.mouse.move(700, 500);
  out.notches = []; for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 100); await wait(1100); out.notches.push(await off()); }
  await go('#work'); await page.mouse.wheel(0, 300); await wait(250);
  await page.click('.rail-strip a[href="#p-campus"]'); await wait(1800); out.clickDuringSnap = await cur() === 4;
  await page.setViewportSize({ width: 1440, height: 900 }); await go('#p-campus'); await wait(800);
  await page.setViewportSize({ width: 390, height: 844 }); await wait(1500);
  out.keepsPlace = await cur() === 4 && await ev(() => { const r = document.getElementById('p-campus').getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.top < innerHeight / 2; });
  await go(); await ev(() => document.querySelector('.rail-strip').scrollIntoView({ block: 'end', behavior: 'instant' })); await wait(600);
  await page.click('.rail-strip a[href="#p-ohrin"]'); await wait(1500);
  out.phoneStripShowsPanel = await ev(() => { const r = document.getElementById('p-ohrin').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2 && r.left >= -1 && r.right <= innerWidth + 1; });
  out.fits = {};
  for (const [w, h] of [[1366, 650], [1280, 640], [1536, 730], [1024, 710], [1024, 740]]) {
    await page.setViewportSize({ width: w, height: h }); await go('#work'); await wait(600);
    out.fits[w + 'x' + h] = await ev(() => ({ mode: document.documentElement.dataset.rail, bad: [...document.querySelectorAll('.panel')].filter(p => { const r = p.getBoundingClientRect(); return [...p.querySelector('.panel-copy').children].some(e => { const b = e.getBoundingClientRect(); return b.top < r.top - 1 || b.bottom > r.bottom + 1; }); }).map(p => p.id) }));
    await page.screenshot({ path: `rail-${w}x${h}.png` });
  }
  return out;
}
