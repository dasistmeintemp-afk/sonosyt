import { $ } from './00-core.js';

// ---- the page title shrinks while scrolling and then moves into the top bar ----------------

function visibleTitle() {
  return [...document.querySelectorAll('main .page-title')].find((h) => h.offsetParent !== null);
}
export function paintTitleBar() {
  const top = document.querySelector('.top');
  const title = visibleTitle();
  const y = window.scrollY;
  top.classList.toggle('scrolled', y > 4);
  if (!title) { top.classList.remove('titled'); return; }
  const progress = Math.max(0, Math.min(1, y / 70));
  title.style.transform = `scale(${1 - progress * .18})`;
  title.style.opacity = String(1 - progress * .7);
  const gone = title.getBoundingClientRect().bottom < top.getBoundingClientRect().bottom;
  top.classList.toggle('titled', gone);
  if (gone) $('topTitle').textContent = title.textContent;
}
window.addEventListener('scroll', () => requestAnimationFrame(paintTitleBar), {passive: true});
$('topTitle').onclick = () => window.scrollTo({top: 0, behavior: 'smooth'});
