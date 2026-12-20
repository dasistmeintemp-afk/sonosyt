import { $, state } from './00-core.js';
import { buzz, el, icon } from './01-helpers.js';
import { bridge } from './02-settings.js';
import { here } from './05-navigation.js';
import { nv } from './19-video.js';
import { isPlaying, refreshStatus } from './22-player.js';

// ---- full screen video ---------------------------------------------------------------------
// In the Android app the app itself goes full screen and turns to landscape; in a
// browser the page asks for full screen. Back, Esc or the button leave it again.

export const isFullscreen = () => $('player').classList.contains('fullscreen');
export function fullButton() {
  const b = el('button', '');
  b.id = 'npFull';
  b.append(icon(isFullscreen() ? 'full-exit' : 'full'));
  b.setAttribute('aria-label', isFullscreen() ? 'Vollbild beenden' : 'Vollbild');
  b.onclick = (e) => { e.stopPropagation(); buzz(); setFullscreen(!isFullscreen()); };
  return b;
}
function paintFullButton() {
  const old = $('npFull');
  if (old) old.replaceWith(fullButton());
}
export function setFullscreen(on) {
  if (on === isFullscreen() || (on && !$('player').classList.contains('video'))) return;
  $('player').classList.toggle('fullscreen', on);
  if (window.SonosytApp && window.SonosytApp.setFullscreen) {
    bridge('setFullscreen', on);
  } else if (on && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen({navigationUI: 'hide'})
      .then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'))
      .catch(() => {});   // not allowed: the video still fills the page
  } else if (!on && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  if (on) { history.pushState({kind: 'fullscreen'}, ''); peek(false); }
  else if (here() === 'fullscreen') history.back();
  paintFullButton();
}
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && isFullscreen() && !(window.SonosytApp && window.SonosytApp.setFullscreen)) setFullscreen(false);
});
$('npVideo').addEventListener('dblclick', (e) => { e.preventDefault(); setFullscreen(!isFullscreen()); });

// Landscape with a video: the picture fills the screen. A tap shows the controls
// for a few seconds.
let peekTimer;
function peek(on) {
  $('player').classList.toggle('cinema-peek', on);
  clearTimeout(peekTimer);
  if (on) peekTimer = setTimeout(() => $('player').classList.remove('cinema-peek'), 5000);
}
$('npVideo').addEventListener('click', () => {
  if (matchMedia('(orientation: landscape)').matches || isFullscreen()) peek(!$('player').classList.contains('cinema-peek'));
});
$('player').addEventListener('click', (e) => {   // while the controls show: using them keeps them,
  if (!$('player').classList.contains('cinema-peek') || e.target.closest('#npVideo')) return;
  peek(!!e.target.closest('button, input, #nowMeta'));   // a tap on empty space hides them
});

// More frequent position reports while the picture is shown: the closer the clock.
setInterval(() => { if (nv && isPlaying() && Date.now() - state.statusAt > 1200) refreshStatus(); }, 1500);
