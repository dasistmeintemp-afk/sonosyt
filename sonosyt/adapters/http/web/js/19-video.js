import { $, state } from './00-core.js';
import { el, toast } from './01-helpers.js';
import { bridge, settings } from './02-settings.js';
import { isFullscreen, setFullscreen, videoControls } from './20-fullscreen.js';
import { isPlaying, livePosition } from './22-player.js';

// ---- video in the full-screen player -----------------------------------------------------

// The video plays muted on the phone and is kept at the position the speakers
// report; the sound only ever comes from Sonos. The picture comes through our
// own server (/video/<id>.mp4), so every video works - also the many music
// videos that YouTube's embedded player refuses. The embedded player remains
// as a fallback, and for livestreams.
export let nv = null, nvId = null;     // our own <video>
let yt = null, ytId = null, ytReady = false, ytApi = null;   // YouTube's player (fallback)
const nativeFailed = new Set(), ytFailed = new Set();

// Sonos reports whole seconds only. Each report pins the moment playback began to
// a one-second window; intersecting the windows of successive reports narrows it
// to a fraction of a second, so the picture can follow the sound closely.
const clock = {key: null, lo: 0, hi: 0};
const clockKey = (s) => s && s.video_id + '|' + (s.queue_position || 0);

export function noteClock(s, sentAt, gotAt) {
  if (!s || s.state !== 'PLAYING' || s.live || !s.title) { clock.key = null; return; }
  const lo = sentAt / 1000 - s.position - 1, hi = gotAt / 1000 - s.position;
  if (clock.key !== clockKey(s) || lo > clock.hi + 0.3 || hi < clock.lo - 0.3) {   // new track or a jump
    Object.assign(clock, {key: clockKey(s), lo, hi});
    return;
  }
  clock.lo = Math.max(clock.lo, lo);
  clock.hi = Math.min(clock.hi, hi);
  if (clock.lo > clock.hi) clock.lo = clock.hi = (clock.lo + clock.hi) / 2;
}

function videoPosition() {
  const rough = livePosition();
  if (!state.status || state.status.state !== 'PLAYING' || clock.key !== clockKey(state.status)) return rough;
  const fine = Date.now() / 1000 - (clock.lo + clock.hi) / 2;
  return Math.abs(fine - rough) < 1.6 ? fine : rough;   // a seek from this phone wins at once
}

function wantVideo() {
  return settings.video && $('player').classList.contains('expanded') && !document.hidden
    && !!state.status && !!state.status.video_id && !!state.status.title && !ytFailed.has(state.status.video_id);
}

export function stopVideo() {
  if (nv) { nv.pause(); nv.removeAttribute('src'); try { nv.load(); } catch (e) {} }
  nv = null; nvId = null;
  if (yt) { try { yt.destroy(); } catch (e) {} }
  yt = null; ytId = null; ytReady = false;
  $('npVideo').replaceChildren();
  $('player').classList.remove('video', 'video-ready');
  bridge('keepScreenOn', false);
  bridge('setVideoShowing', false);
}

export function syncVideo() {
  if (!wantVideo()) { if (isFullscreen()) setFullscreen(false); if (nv || yt || ytId) stopVideo(); return; }
  const id = state.status.video_id;
  if (nvId === id) return alignNative(false);
  if (ytId === id) return alignVideo(false);
  stopVideo();
  if (!state.status.live && !nativeFailed.has(id)) startNative(id); else startEmbed(id);
}

function showVideoBox() {
  $('npVideo').style.backgroundImage = $('npBg').style.backgroundImage;   // the cover until frames arrive
  $('player').classList.add('video');
  bridge('setVideoShowing', true);   // leaving the app then keeps the picture in a small window
}

function startNative(id) {
  const v = document.createElement('video');
  v.muted = v.defaultMuted = true;
  v.playsInline = true;
  v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
  v.preload = 'auto';
  v.disablePictureInPicture = true;
  v.addEventListener('loadedmetadata', () => alignNative(true));
  v.addEventListener('playing', () => { if (nv === v) $('player').classList.add('video-ready'); });
  v.addEventListener('error', () => {
    if (nv !== v) return;
    nativeFailed.add(id);
    stopVideo();
    syncVideo();   // try YouTube's own player instead
  });
  v.src = `/video/${id}.mp4#t=${Math.floor(videoPosition())}`;
  nv = v; nvId = id;
  $('npVideo').replaceChildren(v, videoControls());
  showVideoBox();
}

// Keeps our video with the speakers: a jump when far off, otherwise a slightly
// faster or slower picture until it has caught up - smooth, no visible skips.
function alignNative(force) {
  const v = nv;
  if (!v || v.readyState < 1) return;
  const target = Math.max(0, videoPosition() + (Number(settings.videoOffset) || 0));
  if (!isPlaying()) {
    if (!v.paused) v.pause();
    v.playbackRate = 1;
    bridge('keepScreenOn', false);
    if (Math.abs(v.currentTime - target) > 0.5 && !v.seeking) v.currentTime = target;
    return;
  }
  bridge('keepScreenOn', true);
  if (v.paused) v.play().catch(() => {});
  if (v.seeking) return;
  const behind = target - v.currentTime;
  if (force || Math.abs(behind) > 1.5) {
    v.playbackRate = 1;
    v.currentTime = target + 0.25;   // decoding after a jump takes a moment
  } else if (Math.abs(behind) > 0.08) {
    v.playbackRate = 1 + Math.max(-0.1, Math.min(0.1, behind * 0.4));
  } else {
    v.playbackRate = 1;
  }
}

function loadYtApi() {
  if (!ytApi) {
    ytApi = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = resolve;
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = () => { ytApi = null; reject(new Error('YouTube nicht erreichbar')); };
      document.head.append(script);
    });
  }
  return ytApi;
}

export function alignVideo(force) {
  if (!yt || !ytReady) return;
  try {
    const playerState = yt.getPlayerState();   // 1 playing, 3 buffering
    if (!isPlaying()) {
      if (playerState === 1 || playerState === 3) { yt.pauseVideo(); bridge('keepScreenOn', false); }
      return;
    }
    if (playerState !== 1) bridge('keepScreenOn', true);
    if (playerState !== 1 && playerState !== 3) yt.playVideo();
    if (!state.status.live) {
      const target = Math.max(0, videoPosition() + (Number(settings.videoOffset) || 0));
      if (force || Math.abs(yt.getCurrentTime() - target) > 1.2) yt.seekTo(target, true);
    }
  } catch (e) { /* player not ready for this call yet */ }
}

async function startEmbed(id) {
  ytId = id;
  try { await loadYtApi(); } catch (e) { ytId = null; ytFailed.add(id); return; }
  if (ytId !== id || !wantVideo() || yt) return;   // changed while loading
  const holder = el('div');
  $('npVideo').replaceChildren(holder, videoControls());
  showVideoBox();
  yt = new YT.Player(holder, {
    videoId: id, width: '100%', height: '100%', host: 'https://www.youtube-nocookie.com',
    playerVars: {autoplay: 1, mute: 1, controls: 0, playsinline: 1, disablekb: 1, rel: 0, fs: 0,
                 iv_load_policy: 3, start: Math.floor(livePosition())},
    events: {
      onReady: () => { ytReady = true; try { yt.mute(); } catch (e) {} alignVideo(true); },
      onStateChange: (e) => { if (e.data === 1) $('player').classList.add('video-ready'); },
      onError: () => {
        ytFailed.add(id);
        stopVideo();
        toast('Für dieses Video gibt es kein Bild – es bleibt beim Cover.');
      },
    },
  });
}

// Looks the next video up on the server already, so the picture appears at once
// when the full-screen player opens.
let warmedVideo = null;
export function warmVideo() {
  const id = state.status && state.status.video_id;
  if (!settings.video || !id || state.status.live || id === warmedVideo || nativeFailed.has(id) || document.hidden) return;
  warmedVideo = id;
  fetch(`/video/${id}.mp4`, {method: 'HEAD'}).catch(() => {});
}
