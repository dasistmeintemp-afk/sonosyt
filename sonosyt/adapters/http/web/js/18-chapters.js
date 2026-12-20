// ---- chapters of long videos (DJ sets, concerts) -----------------------------------------

var LONG_VIDEO = 20 * 60;   // var: paint() may run before this line
var chapters = {id: null, list: []};
async function loadChapters(s) {
  if (chapters.id === s.video_id) return;
  chapters = {id: s.video_id, list: []};
  try {
    const r = await api(`/api/chapters?id=${encodeURIComponent(s.video_id)}&duration=${s.duration || 0}`);
    if (chapters.id === s.video_id) { chapters.list = r.chapters; paintChapter(); }
  } catch (e) { /* no chapters then */ }
}

function chapterIndex(pos) {
  let i = -1;
  chapters.list.forEach((c, n) => { if (c.start <= pos) i = n; });
  return i;
}

function paintChapter() {
  const s = status;
  const show = !!(s && s.video_id === chapters.id && chapters.list.length);
  $('npChapter').hidden = !show;
  if (!show) return;
  const i = Math.max(0, chapterIndex(livePosition()));
  $('npChapterText').textContent = `Kapitel ${i + 1}/${chapters.list.length} · ${chapters.list[i].title}`;
  if (!$('chapterSheet').hidden) renderChapters();
}

// Little marks in the seek bar where chapters start; while dragging, the chapter's name.
function paintChapterMarks() {
  const s = status;
  const marks = $('seekMarks');
  const show = !!(s && s.video_id === chapters.id && chapters.list.length && s.duration);
  const key = show ? chapters.id + s.duration : '';
  if (marks.dataset.key === key) return;
  marks.dataset.key = key;
  marks.querySelectorAll('i').forEach((i) => i.remove());
  if (!show) return;
  chapters.list.slice(1).forEach((c) => {
    const tick = el('i');
    tick.style.left = (c.start / s.duration * 100).toFixed(2) + '%';
    marks.append(tick);
  });
}

function showSeekTip(seconds) {
  const tip = $('seekTip');
  if (!status || status.video_id !== chapters.id || !chapters.list.length || !status.duration) { tip.hidden = true; return; }
  const i = Math.max(0, chapterIndex(seconds));
  tip.textContent = `${fmt(seconds)} · ${chapters.list[i].title}`;
  tip.style.left = Math.min(88, Math.max(12, seconds / status.duration * 100)).toFixed(1) + '%';
  tip.hidden = false;
}

function renderChapters() {
  const now = chapterIndex(livePosition());
  $('chapterList').replaceChildren(...chapters.list.map((c, i) => {
    const li = el('li');
    const b = el('button', i === now ? 'now' : '');
    b.append(el('time', '', fmt(c.start)), el('span', '', c.title));
    b.onclick = () => {
      buzz();
      if (status) { status.position = c.start; statusAt = Date.now(); }
      control('seek', c.start);
      closeSheet();
      toast(`Kapitel: ${c.title}`);
    };
    li.append(b);
    return li;
  }));
}

$('npChapter').onclick = (e) => {
  e.stopPropagation();
  renderChapters();
  openSheet('chapterSheet');
  const now = $('chapterList').querySelector('.now');
  if (now) now.scrollIntoView({block: 'center'});
};

function isPlaying() {
  return !!status && (status.state === 'PLAYING' || status.state === 'TRANSITIONING');
}

$('toggle').onclick = () => {
  buzz();
  const next = isPlaying() ? 'pause' : 'play';
  if (status) { status.state = next === 'play' ? 'PLAYING' : 'PAUSED_PLAYBACK'; statusAt = Date.now(); }
  paint();
  control(next);
};
document.querySelectorAll('[data-action]').forEach((b) => { b.onclick = () => control(b.dataset.action); });

$('seek').oninput = () => {
  seeking = true; fill($('seek')); $('pos').textContent = fmt($('seek').value);
  showSeekTip(Number($('seek').value));
};
$('seek').addEventListener('change', () => { $('seekTip').hidden = true; });
$('seek').onchange = async () => {
  const target = Number($('seek').value);
  if (status) { status.position = target; statusAt = Date.now(); }
  seeking = false;
  await control('seek', target);
};

function livePosition() {
  if (!status) return 0;
  const drift = status.state === 'PLAYING' ? (Date.now() - statusAt) / 1000 : 0;
  const pos = status.position + drift;
  return status.duration ? Math.min(pos, status.duration) : pos;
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

function paint() {
  const s = status;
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
      coverIsSquare = false;   // decided anew once the picture is looked at
      $('npBg').style.backgroundImage = `url("${cover}")`;
    }
    $('art').classList.toggle('square', !s.video_id || (coverIsSquare && tintFor === s.video_id));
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
  const icon = isPlaying() ? '#i-pause' : '#i-play';
  if ($('toggleIcon').getAttribute('href') !== icon) {
    $('toggleIcon').setAttribute('href', icon);
    restartAnimation($('toggle'), 'morph');
  }
  $('toggle').setAttribute('aria-label', isPlaying() ? 'Pause' : 'Wiedergabe');
  const seekable = has && s.duration > 0 && !s.live;
  $('seek').disabled = !seekable;
  if (!seeking) {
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
