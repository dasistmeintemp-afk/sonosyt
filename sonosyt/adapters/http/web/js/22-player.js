import { $, state } from './00-core.js';
import { api, buzz, el, fill, fmt, speaker, store, toast } from './01-helpers.js';
import { settings } from './02-settings.js';
import { tintFor, tintFrom } from './03-cover-colour.js';
import { collapsePlayer, docked, expandPlayer, here, leavePlayer } from './05-navigation.js';
import { paintGroupButtons } from './06-rooms.js';
import { isFavorite, restartAnimation, toggleFavorite } from './07-library.js';
import { artistOf, openArtist, songTitle } from './11-radio-artists.js';
import { markCurrent } from './14-track-rows.js';
import { openMenu } from './15-track-menu.js';
import { control } from './16-playing.js';
import { paintUpNext } from './17-up-next.js';
import { LONG_VIDEO, loadChapters, paintChapter, paintChapterMarks } from './18-chapters.js';
import { noteClock, syncVideo, warmVideo } from './19-video.js';
import { paintVideoControls } from './20-fullscreen.js';
import { loadLyrics, lyricsFor, lyricsInPlayer, setLyricsMode } from './21-lyrics.js';
import { showVolume } from './23-volume.js';
import { loadQueue, openQueue } from './24-queue.js';
import { paintOptions } from './25-playback-options.js';
import { openRoomPicker } from './26-rooms-sheet.js';
import { paintSettings } from './27-settings-sheet.js';
import { checkServerVersion } from './29-server-updates.js';

// ---- full-screen player ------------------------------------------------------------------

export const nowTrack = () => ({id: state.status.video_id, title: state.status.title, uploader: state.status.artist || ''});
['nowMeta', 'art', 'noart'].forEach((id) => { $(id).onclick = expandPlayer; });
// In the full-screen player the artist's name leads to their songs.
$('nowSub').addEventListener('click', (e) => {
  if (!$('player').classList.contains('expanded') || !state.status || !state.status.video_id) return;
  e.stopPropagation();
  buzz();
  const name = artistOf(nowTrack());
  leavePlayer(() => openArtist(name));
});
$('npClose').onclick = () => { if (here() === 'player') history.back(); else collapsePlayer(); };

// Gestures on the player: swipe down closes the full-screen view; swipe sideways
// on the cover (or on the mini player) skips to the next or previous track.
let swipe = null;
$('player').addEventListener('touchstart', (e) => {
  const expanded = $('player').classList.contains('expanded');
  if (e.target.closest('input, button:not(#npClose)') && !e.target.closest('#nowMeta')) { swipe = null; return; }
  swipe = {x: e.touches[0].clientX, y: e.touches[0].clientY, expanded,
           onCover: !expanded || !!e.target.closest('#art, #noart, #npVideo, #nowMeta, #npLyricsView'),
           atTop: !expanded || $('player').scrollTop === 0};
}, {passive: true});
$('player').addEventListener('touchmove', (e) => {
  if (!swipe || !swipe.onCover) return;
  const dx = e.touches[0].clientX - swipe.x, dy = e.touches[0].clientY - swipe.y;
  const sideways = Math.abs(dx) > 30 && Math.abs(dy) < Math.abs(dx) / 2;
  $('player').classList.toggle('nudge-left', sideways && dx < 0);
  $('player').classList.toggle('nudge-right', sideways && dx > 0);
}, {passive: true});
$('player').addEventListener('touchend', (e) => {
  $('player').classList.remove('nudge-left', 'nudge-right');
  if (!swipe) return;
  const dx = e.changedTouches[0].clientX - swipe.x, dy = e.changedTouches[0].clientY - swipe.y;
  const s = swipe;
  swipe = null;
  if (s.onCover && Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) / 2) {
    buzz();
    control(dx < 0 ? 'next' : 'previous');
    toast(dx < 0 ? 'Nächster Titel' : 'Vorheriger Titel');
  } else if (s.expanded && s.onCover && dy < -80 && Math.abs(dx) < -dy / 2) {
    buzz();
    setLyricsMode(true);
  } else if (s.expanded && s.atTop && here() === 'player' && dy > 90 && Math.abs(dx) < dy / 2 && !docked()) {
    if (lyricsInPlayer() && e.target.closest('#npLyricsView')) return;
    $('npClose').onclick();
  }
}, {passive: true});
['npRoom', 'npRoomsBtn', 'miniGroup'].forEach((id) => { $(id).onclick = (e) => { e.stopPropagation(); openRoomPicker(); }; });
$('npQueue').onclick = () => openQueue();
$('npLyrics').onclick = () => setLyricsMode(!lyricsInPlayer());
$('npStar').onclick = async (e) => {
  e.stopPropagation(); buzz();
  restartAnimation($('npStar'), 'burst');
  await toggleFavorite(nowTrack()); paint();
};
$('npMore').onclick = () => openMenu(nowTrack(), null);
$('npShuffle').onclick = () => { buzz(); $('optShuffle').onclick(); };
$('npRepeat').onclick = () => { buzz(); $('optRepeat').onclick(); };
$('dur').onclick = () => { settings.remaining = !settings.remaining; store('settings', settings); paint(); };

export async function refreshStatus() {
  if (!speaker() || document.hidden) return;
  let fresh;
  const sentAt = Date.now();
  try {
    fresh = await api('/api/status?speaker=' + encodeURIComponent(speaker()));
  } catch (e) {
    // Only a failed connection counts; a server answer with an error does not.
    if (e instanceof TypeError && ++state.offline === 3) {
      toast('Server nicht erreichbar. Bist du im Heim-WLAN?', true);
    }
    return;
  }
  if (state.offline >= 2) checkServerVersion();   // back after an outage: maybe it was updated
  state.offline = 0;
  state.status = fresh;
  state.statusAt = Date.now();
  noteClock(state.status, sentAt, state.statusAt);
  warmVideo();
  if (Date.now() - state.volumeTouched > 3000) showVolume(state.status.volume);
  paint();
  if (!$('sheet').hidden && !state.dragging) loadQueue();
}

export function isPlaying() {
  return !!state.status && (state.status.state === 'PLAYING' || state.status.state === 'TRANSITIONING');
}

export function livePosition() {
  if (!state.status) return 0;
  const drift = state.status.state === 'PLAYING' ? (Date.now() - state.statusAt) / 1000 : 0;
  const pos = state.status.position + drift;
  return state.status.duration ? Math.min(pos, state.status.duration) : pos;
}

// The ring around the mini player's play button; a jump (new track, seek) is not animated.
let ringShare = 0;

function paintRing(s, share) {
  const ring = document.querySelector('#toggle .ring');
  ring.classList.toggle('endless', !!(s && s.live));
  const jump = Math.abs(share - ringShare) > 0.05 || share < ringShare;
  ring.classList.toggle('jump', jump);
  if (jump) void ring.getBoundingClientRect();   // apply without transition first
  $('ringFill').style.strokeDashoffset = (100 - share * 100).toFixed(2);
  ringShare = share;
}

export function paint() {
  const s = state.status;
  const has = !!(s && s.title);
  const shown = has ? {title: s.title, uploader: s.artist, duration: s.duration} : null;
  $('nowTitle').textContent = has ? songTitle(shown) : 'Nichts in Wiedergabe';
  $('nowSub').textContent = has ? (artistOf(shown) || '\u00a0') : '\u00a0';
  // Our own tracks get the sharp widescreen cover; anything else what Sonos reports.
  const cover = !has ? '' : s.video_id ? `https://i.ytimg.com/vi/${s.video_id}/hq720.jpg` : s.album_art;
  if (cover) {
    if ($('art').dataset.want !== cover) {
      $('art').dataset.want = cover;
      $('art').dataset.broken = '';
      $('art').dataset.fallback = s.video_id ? (s.album_art || '') : '';
      $('art').src = cover;
      state.coverIsSquare = false;   // decided anew once the picture is looked at
      $('npBg').style.backgroundImage = `url("${cover}")`;
    }
    $('art').classList.toggle('square', !s.video_id || (state.coverIsSquare && tintFor === s.video_id));
    const broken = $('art').dataset.broken === '1';
    $('art').hidden = broken; $('noart').hidden = !broken;
  } else {
    $('art').dataset.want = '';
    $('npBg').style.backgroundImage = '';
    $('art').hidden = true; $('noart').hidden = false;
  }
  const muted = !!(s && s.muted);
  $('muteBtn').setAttribute('aria-pressed', muted);
  $('muteBtn').setAttribute('aria-label', muted ? 'Ton wieder einschalten' : 'Stummschalten');
  $('muteIcon').setAttribute('href', muted ? '#i-vol-off' : '#i-vol');
  $('volumeRow').classList.toggle('muted', muted);
  $('npRoomName').textContent = speaker();
  $('player').classList.toggle('idle', !has);
  const share = !has ? 0 : s.live ? 1 : s.duration > 0 ? Math.min(1, livePosition() / s.duration) : 0;
  $('miniFill').style.width = (share * 100).toFixed(2) + '%';
  paintRing(has ? s : null, share);
  tintFrom(has ? s.video_id : null);
  const ours = !!(has && s.video_id);
  const fav = ours && isFavorite(s.video_id);
  $('npStar').hidden = !ours;
  $('npStar').setAttribute('aria-pressed', fav);
  $('npStar').setAttribute('aria-label', fav ? 'Aus den Favoriten entfernen' : 'Als Favorit merken');
  $('npStarIcon').setAttribute('href', fav ? '#i-star' : '#i-star-o');
  $('npMore').disabled = !ours;
  $('npShuffle').setAttribute('aria-pressed', !!(s && s.shuffle));
  $('npRepeat').setAttribute('aria-pressed', !!(s && s.repeat));
  $('npRepeatIcon').setAttribute('href', s && s.repeat === 2 ? '#i-repeat-one' : '#i-repeat');
  $('npRepeat').setAttribute('aria-label', s && s.repeat === 2 ? 'Titel wiederholen' : s && s.repeat ? 'Alle wiederholen' : 'Wiederholen');
  paintGroupButtons();
  const playIcon = isPlaying() ? '#i-pause' : '#i-play';
  if ($('toggleIcon').getAttribute('href') !== playIcon) {
    $('toggleIcon').setAttribute('href', playIcon);
    restartAnimation($('toggle'), 'morph');
  }
  $('toggle').setAttribute('aria-label', isPlaying() ? 'Pause' : 'Wiedergabe');
  const seekable = has && s.duration > 0 && !s.live;
  $('seek').disabled = !seekable;
  if (!state.seeking) {
    $('seek').max = seekable ? s.duration : 1;
    $('seek').value = seekable ? livePosition() : 0;
    fill($('seek'));
    $('pos').textContent = has ? fmt(livePosition()) : ' ';
  }
  $('dur').textContent = seekable
    ? (settings.remaining ? '-' + fmt(s.duration - livePosition()) : fmt(s.duration))
    : (has && s.live ? 'LIVE' : ' ');
  // mini player: the time left before the artist ("noch 2:31 · Kanal"), so it is never cut off
  if (seekable) $('nowSub').prepend(el('span', 'left', 'noch ' + fmt(Math.max(0, s.duration - livePosition())) + ' · '));
  if (has && s.video_id && !s.live && s.duration >= LONG_VIDEO) loadChapters(s);
  paintChapter();
  paintChapterMarks();
  paintVideoControls();
  paintUpNext();
  paintOptions();
  if (!$('settingsSheet').hidden) paintSettings();
  if ((!$('lyricsSheet').hidden || lyricsInPlayer()) && has && s.video_id && s.video_id !== lyricsFor) loadLyrics();
  $('npLyrics').disabled = !(has && s.video_id && !s.live);
  markCurrent();
  syncVideo();
}

function coverFailed() {
  const fallback = $('art').dataset.fallback;
  if (fallback && $('art').src !== fallback) {   // no widescreen cover for this video
    $('art').dataset.fallback = '';
    $('art').src = fallback;
    $('npBg').style.backgroundImage = `url("${fallback}")`;
    return;
  }
  $('art').dataset.broken = '1';
  $('art').hidden = true; $('noart').hidden = false;
}

$('art').onerror = coverFailed;

// For a missing cover YouTube answers with a tiny grey placeholder instead of an error.
$('art').onload = () => { if ($('art').naturalWidth <= 120 && $('art').dataset.fallback) coverFailed(); };
