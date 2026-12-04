import { html, ic } from './lib.js';
import { newsFeature } from './cards.js';

const AUTOPLAY_MS = 6000;
const SETTLE_MS = 700;

/** Featured-news carousel: swipeable track of feature cards with arrows, dots and autoplay. */
export function newsCarousel(items) {
  if (items.length < 2) return newsFeature(items[0]);
  return html`<div class="carousel" data-carousel aria-roledescription="carrossel" aria-label="Notícias em destaque">
    <div class="carousel-track">
      ${items.map((n, i) => html`<div class="carousel-slide" role="group" aria-roledescription="slide" aria-label="${i + 1} de ${items.length}">${newsFeature(n)}</div>`)}
    </div>
    <button type="button" class="carousel-btn prev" data-dir="-1" aria-label="Notícia anterior">${ic('chevron')}</button>
    <button type="button" class="carousel-btn next" data-dir="1" aria-label="Próxima notícia">${ic('chevron')}</button>
    <div class="carousel-dots">
      ${items.map((_, i) => html`<button type="button" data-go="${i}" aria-label="Ir para a notícia ${i + 1}"></button>`)}
    </div>
  </div>`;
}

/** Wires every carousel inside root. Autoplay stops by itself once the carousel leaves the page. */
export function mountCarousels(root) {
  root.querySelectorAll('[data-carousel]').forEach(setup);
}

function setup(el) {
  const track = el.querySelector('.carousel-track');
  const slides = [...track.children];
  const dots = [...el.querySelectorAll('[data-go]')];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let current = 0;
  let paused = false;
  let settleTimer;

  // Optional linked list next to the carousel: shows the other slides, upcoming ones first.
  const rows = [...(el.parentElement?.querySelectorAll('[data-carousel-rows] [data-row]') || [])];

  const mark = (i) => {
    current = i;
    slides.forEach((s, k) => { s.inert = k !== i; });
    dots.forEach((d, k) => d.setAttribute('aria-current', String(k === i)));
    rows.forEach((r) => {
      const k = Number(r.dataset.row);
      r.hidden = k === i;
      r.style.order = String((k - i + slides.length) % slides.length);
    });
  };
  const go = (i) => {
    const next = (i + slides.length) % slides.length;
    const left = slides[next].offsetLeft;
    track.scrollTo({ left, behavior: reduceMotion ? 'auto' : 'smooth' });
    mark(next);
    // Some browsers drop programmatic smooth scrolling on snap containers; land on the slide anyway.
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      if (current === next && Math.abs(track.scrollLeft - left) > 2) track.scrollTo({ left, behavior: 'auto' });
    }, SETTLE_MS);
  };

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-dir],[data-go]');
    if (!btn) return;
    go(btn.dataset.go !== undefined ? Number(btn.dataset.go) : current + Number(btn.dataset.dir));
  });
  // Keep the dots in sync when the user swipes the track.
  let scrollTimer;
  track.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      const i = Math.round(track.scrollLeft / track.clientWidth);
      if (i !== current && slides[i]) mark(i);
    }, 80);
  }, { passive: true });

  el.addEventListener('pointerenter', () => { paused = true; });
  el.addEventListener('pointerleave', () => { paused = false; });
  el.addEventListener('focusin', () => { paused = true; });
  el.addEventListener('focusout', () => { paused = false; });

  mark(0);
  if (reduceMotion) return;
  const timer = setInterval(() => {
    if (!el.isConnected) { clearInterval(timer); return; }
    if (!paused && !document.hidden) go(current + 1);
  }, AUTOPLAY_MS);
}
