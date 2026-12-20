import { $, state } from './00-core.js';
import { buzz, el, fill, fmt, icon } from './01-helpers.js';
import { bridge } from './02-settings.js';
import { here } from './05-navigation.js';
import { control } from './16-playing.js';
import { nv } from './19-video.js';
import { isPlaying, livePosition, refreshStatus } from './22-player.js';

// ---- full screen video ---------------------------------------------------------------------
// In the Android app the app itself goes full screen and turns to landscape; in a
// browser the page asks for full screen. Back, Esc or the button on the video leave it.

export const isFullscreen = () => $('player').classList.contains('fullscreen');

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
  if (on) history.pushState({kind: 'fullscreen'}, '');
  else if (here() === 'fullscreen') history.back();
  paintVideoControls();
}
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && isFullscreen() && !(window.SonosytApp && window.SonosytApp.setFullscreen)) setFullscreen(false);
});

// ---- controls on the video, as in a video app -----------------------------------------------
// A tap on the video shows them (previous / play-pause / next, time, seek bar, full
// screen) and they fade out again after a few seconds; a tap beside them hides them.

const SHOWN_FOR = 3000;
let controls = null, hideTimer = null, dragging = false, reportedPlaying = null;

function videoButton(id, name, label, action) {
  const b = el('button', 'vc-btn');
  b.id = id;
  b.setAttribute('aria-label', label);
  b.append(icon(name));
  b.onclick = (e) => { e.stopPropagation(); buzz(); action(); showControls(true); };
  return b;
}

// Built once; every new video (ours or YouTube's) gets the same controls on top.
export function videoControls() {
  if (controls) return controls;
  controls = el('div', 'vc');
  controls.id = 'vidControls';
  const top = el('div', 'vc-top');
  top.append(videoButton('vcExit', 'down', 'Vollbild beenden', () => setFullscreen(false)));
  const middle = el('div', 'vc-mid');
  middle.append(videoButton('vcPrev', 'prev', 'Vorheriger Titel', () => control('previous')),
                videoButton('vcPlay', 'play', 'Wiedergabe', () => $('toggle').onclick()),
                videoButton('vcNext', 'next', 'Nächster Titel', () => control('next')));
  const bottom = el('div', 'vc-bottom');
  const seek = el('input');
  seek.type = 'range';
  seek.id = 'vcSeek';
  seek.min = 0;
  seek.setAttribute('aria-label', 'Position im Titel');
  seek.oninput = () => { dragging = true; fill(seek); $('vcTime').textContent = timeText(Number(seek.value)); showControls(true); };
  seek.onchange = () => {
    dragging = false;
    const target = Number(seek.value);
    if (state.status) { state.status.position = target; state.statusAt = Date.now(); }
    control('seek', Math.floor(target));
  };
  seek.addEventListener('click', (e) => e.stopPropagation());
  bottom.append(el('span', 'vc-time'), seek,
                videoButton('vcFull', 'full', 'Vollbild', () => setFullscreen(!isFullscreen())));
  bottom.firstChild.id = 'vcTime';
  controls.append(top, middle, bottom);
  return controls;
}

function timeText(position) {
  const s = state.status;
  return s && s.duration && !s.live ? `${fmt(position)} / ${fmt(s.duration)}` : 'LIVE';
}

function showControls(on) {
  if (!controls) return;
  controls.classList.toggle('show', on);
  clearTimeout(hideTimer);
  if (on) {
    paintVideoControls();
    if (isPlaying()) hideTimer = setTimeout(() => { if (!dragging) controls.classList.remove('show'); }, SHOWN_FOR);
  }
}

// Kept up to date by paint(), so they are right whenever they appear.
export function paintVideoControls() {
  if (!controls) return;
  const s = state.status;
  const playing = isPlaying();
  if (playing !== reportedPlaying) { reportedPlaying = playing; bridge('setVideoPlaying', playing); }
  controls.querySelector('#vcPlay use').setAttribute('href', playing ? '#i-pause' : '#i-play');
  controls.querySelector('#vcPlay').setAttribute('aria-label', playing ? 'Pause' : 'Wiedergabe');
  const full = isFullscreen();
  controls.querySelector('#vcFull use').setAttribute('href', full ? '#i-full-exit' : '#i-full');
  controls.querySelector('#vcFull').setAttribute('aria-label', full ? 'Vollbild beenden' : 'Vollbild');
  const seek = controls.querySelector('#vcSeek');
  const seekable = !!(s && s.duration && !s.live);
  seek.disabled = !seekable;
  if (!dragging) {
    seek.max = seekable ? s.duration : 1;
    seek.value = seekable ? livePosition() : 0;
    fill(seek);
    controls.querySelector('#vcTime').textContent = timeText(livePosition());
  }
}

// In the portrait player the controls below the video are enough: a tap goes full screen.
const cinema = window.matchMedia('(orientation: landscape) and (max-height: 520px)');
$('npVideo').addEventListener('click', (e) => {
  if (e.target.closest('.vc-btn, #vcSeek')) return;
  if (!isFullscreen() && !cinema.matches) return setFullscreen(true);
  showControls(!(controls && controls.classList.contains('show')));
});

// More frequent position reports while the picture is shown: the closer the clock.
setInterval(() => { if (nv && isPlaying() && Date.now() - state.statusAt > 1200) refreshStatus(); }, 1500);
