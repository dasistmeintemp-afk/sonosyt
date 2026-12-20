import { state } from './00-core.js';
import { buzz, toast } from './01-helpers.js';
import { isFavorite, toggleFavorite } from './07-library.js';
import { renderResults } from './14-track-rows.js';
import { play } from './16-playing.js';

// ---- swipe on a list row: left = play next, right = favourite --------------------------------

let rowSwipe = null, swipedAt = 0;
document.addEventListener('click', (e) => {
  if (Date.now() - swipedAt < 350 && e.target.closest('.tracklist')) { e.stopPropagation(); e.preventDefault(); }
}, true);
document.addEventListener('touchstart', (e) => {
  const li = e.target.closest('.tracklist:not(.rail):not(.quick) > .track');
  if (!li || !li.dataset.id || e.target.closest('.icon-btn')) { rowSwipe = null; return; }
  rowSwipe = {li, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, active: false};
}, {passive: true});
document.addEventListener('touchmove', (e) => {
  if (!rowSwipe) return;
  const dx = e.touches[0].clientX - rowSwipe.x, dy = e.touches[0].clientY - rowSwipe.y;
  if (!rowSwipe.active) {
    if (Math.abs(dy) > 12) { rowSwipe = null; return; }   // scrolling
    if (Math.abs(dx) < 14) return;
    rowSwipe.active = true;
    rowSwipe.li.classList.add('swiping');
  }
  rowSwipe.dx = Math.max(-120, Math.min(120, dx));
  rowSwipe.li.style.setProperty('--dx', rowSwipe.dx + 'px');
  rowSwipe.li.dataset.swipe = rowSwipe.dx < -70 ? 'next' : rowSwipe.dx > 70 ? 'fav' : '';
}, {passive: true});
document.addEventListener('touchend', () => {
  const sw = rowSwipe;
  rowSwipe = null;
  if (!sw || !sw.active) return;
  const li = sw.li, action = li.dataset.swipe;
  li.classList.remove('swiping');
  li.style.setProperty('--dx', '0px');
  delete li.dataset.swipe;
  swipedAt = Date.now();   // the tap that may follow the swipe is not a tap
  const t = state.results.find((r) => r.id === li.dataset.id) || [...state.library.history, ...state.library.favorites].find((r) => r.id === li.dataset.id);
  if (!t || !action) return;
  buzz();
  if (action === 'next') {
    play([t.id], 'next', li);
    return;
  }
  toggleFavorite(t).then(() => {
    toast(isFavorite(t.id) ? 'Zu den Favoriten' : 'Aus den Favoriten entfernt');
    if (state.view.kind !== 'home') renderResults();
  });
}, {passive: true});
