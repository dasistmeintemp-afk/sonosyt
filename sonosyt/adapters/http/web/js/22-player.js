// ---- full-screen player ------------------------------------------------------------------

const nowTrack = () => ({id: status.video_id, title: status.title, uploader: status.artist || ''});
['nowMeta', 'art', 'noart'].forEach((id) => { $(id).onclick = expandPlayer; });
// In the full-screen player the artist's name leads to their songs.
$('nowSub').addEventListener('click', (e) => {
  if (!$('player').classList.contains('expanded') || !status || !status.video_id) return;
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

async function refreshStatus() {
  if (!speaker() || document.hidden) return;
  let fresh;
  const sentAt = Date.now();
  try {
    fresh = await api('/api/status?speaker=' + encodeURIComponent(speaker()));
  } catch (e) {
    // Only a failed connection counts; a server answer with an error does not.
    if (e instanceof TypeError && ++offline === 3) {
      toast('Server nicht erreichbar. Bist du im Heim-WLAN?', true);
    }
    return;
  }
  if (offline >= 2) checkServerVersion();   // back after an outage: maybe it was updated
  offline = 0;
  status = fresh;
  statusAt = Date.now();
  noteClock(status, sentAt, statusAt);
  warmVideo();
  if (Date.now() - volumeTouched > 3000) showVolume(status.volume);
  paint();
  if (!$('sheet').hidden && !dragging) loadQueue();
}
