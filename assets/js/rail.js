// Project rail. Three modes, reported on <html data-rail>:
//   pinned  large screens: the section sticks and vertical scroll slides the projects sideways (GSAP)
//   swipe   narrow screens: native horizontal scroll with snap (CSS)
//   stacked reduced motion, short screens, or if GSAP fails to load: plain vertical list
export const PANELS = ['p-draftdrill', 'p-nimana', 'p-campus', 'p-ohrin'];

const root = document.documentElement;
const section = document.getElementById('work');
const view = section.querySelector('.rail-view');
const track = section.querySelector('.rail-track');
const header = document.querySelector('.site-header');
const panels = PANELS.map((id) => document.getElementById(id));
const links = [...section.querySelectorAll('.rail-strip a')];
const last = PANELS.length - 1;

const PIN_QUERY = '(min-width: 56.01rem) and (min-height: 44rem) and (prefers-reduced-motion: no-preference)';
const pinQuery = matchMedia(PIN_QUERY);
const swipeQuery = matchMedia('(max-width: 56rem) and (prefers-reduced-motion: no-preference)');

let st = null; // the ScrollTrigger, only while pinned

function setCurrent(i) {
  links.forEach((a, n) => (n === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
}

function fallbackMode() {
  root.dataset.rail = swipeQuery.matches ? 'swipe' : 'stacked';
}

/** Bring one panel fully into view, in whatever mode the rail is in. Takes an index or a panel id. */
export function jumpTo(target, { instant = false } = {}) {
  const i = typeof target === 'number' ? target : PANELS.indexOf(target);
  if (i < 0 || i > last) return;
  const behavior = instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  if (st) {
    scrollTo({ top: st.start + (i / last) * (st.end - st.start), behavior });
  } else if (root.dataset.rail === 'swipe') {
    track.scrollTo({ left: panels[i].offsetLeft - panels[0].offsetLeft, behavior });
    const r = section.querySelector('.rail').getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) section.scrollIntoView({ behavior });
  } else {
    panels[i].scrollIntoView({ behavior, block: 'start' });
  }
  setCurrent(i);
}

links.forEach((a, i) => a.addEventListener('click', (e) => {
  e.preventDefault();
  history.replaceState(null, '', a.hash);
  jumpTo(i);
}));

// Keyboard users: tabbing to a link in an off-screen panel brings the panel with it.
track.addEventListener('focusin', (e) => {
  if (!e.target.matches(':focus-visible') || root.dataset.rail === 'stacked') return;
  const i = panels.findIndex((p) => p.contains(e.target));
  if (i >= 0) jumpTo(i, { instant: true });
});

// While pinned, #work itself is moved around by the pin, so aim at the pin's start instead.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href="#work"]');
  if (!a || !st) return;
  e.preventDefault();
  history.pushState(null, '', '#work');
  scrollTo({ top: st.start, behavior: 'smooth' });
});

// Which panel is current when the track is scrolled by hand.
track.addEventListener('scroll', () => {
  if (root.dataset.rail !== 'swipe') return;
  const max = track.scrollWidth - track.clientWidth;
  if (track.scrollLeft >= max - 4) return setCurrent(last);
  const step = panels[1].offsetLeft - panels[0].offsetLeft;
  setCurrent(Math.round(track.scrollLeft / step));
}, { passive: true });

if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    if (root.dataset.rail !== 'stacked') return;
    entries.forEach((en) => { if (en.isIntersecting) setCurrent(panels.indexOf(en.target)); });
  }, { rootMargin: '-40% 0px -55% 0px' });
  panels.forEach((p) => io.observe(p));
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

let started = false;
async function startPinning() {
  if (started || !pinQuery.matches) return;
  started = true;
  try {
    await loadScript('/assets/vendor/gsap/gsap.min.js');
    await loadScript('/assets/vendor/gsap/ScrollTrigger.min.js');
  } catch {
    started = false;
    return;
  }
  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);

  gsap.matchMedia().add(PIN_QUERY, () => {
    root.dataset.rail = 'pinned'; // before measuring: the pinned CSS defines the sizes
    track.scrollLeft = 0;
    const distance = () => track.scrollWidth - view.clientWidth;
    const tween = gsap.to(track, {
      x: () => -distance(),
      ease: 'none',
      scrollTrigger: {
        trigger: section,
        pin: true,
        scrub: true,
        start: () => `top ${header.offsetHeight}px`,
        end: () => `+=${distance()}`,
        invalidateOnRefresh: true,
        // No inertia: a jump (strip click, Tab) must not be read as a flick and carried onward.
        snap: { snapTo: 1 / last, inertia: false, directional: false, duration: { min: 0.2, max: 0.5 }, delay: 0.1, ease: 'power1.inOut' },
        onUpdate: (self) => setCurrent(Math.round(self.progress * last)),
      },
    });
    st = tween.scrollTrigger;
    return () => { st = null; track.removeAttribute('style'); fallbackMode(); };
  });

  // The pin adds height above #writing and below, so a deep link has to be re-aimed once.
  const aim = () => {
    ScrollTrigger.refresh();
    const id = location.hash.slice(1);
    if (!st || !id || id === 'top') return;
    if (id === 'work') scrollTo({ top: st.start, behavior: 'instant' });
    else if (PANELS.includes(id)) jumpTo(id, { instant: true });
    else document.getElementById(id)?.scrollIntoView({ behavior: 'instant' });
  };
  if (document.readyState === 'complete') aim();
  else addEventListener('load', aim, { once: true });
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}

fallbackMode();
pinQuery.addEventListener('change', startPinning);
swipeQuery.addEventListener('change', () => { if (!st) fallbackMode(); });
startPinning();
