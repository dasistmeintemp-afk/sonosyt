// ---- lyrics ------------------------------------------------------------------------------

let lyricsFor = null, lyricsData = null, lyricsLine = -1;

async function loadLyrics() {
  const t = nowTrack();
  lyricsFor = t.id; lyricsData = null; lyricsLine = -1;
  $('lyricsTitle').textContent = t.title || 'Songtext';
  $('lyricsBody').replaceChildren(el('div', 'hint', 'Songtext wird gesucht …'));
  let data;
  try { data = await api('/api/lyrics?id=' + encodeURIComponent(t.id)); }
  catch (e) { data = {found: false}; }
  if (lyricsFor !== t.id) return;   // the track changed meanwhile
  lyricsData = data;
  renderLyrics();
}

function renderLyrics() {
  const d = lyricsData;
  const body = $('lyricsBody');
  if (!d || !d.found) {
    return body.replaceChildren(el('div', 'hint', 'Für diesen Titel wurde kein Songtext gefunden.'));
  }
  if (d.instrumental) return body.replaceChildren(el('div', 'hint', 'Instrumental – dieser Titel hat keinen Text.'));
  const nodes = [];
  if (d.synced.length) {
    d.synced.forEach(([time, line]) => {
      const b = el('button', 'lyric', line);
      b.onclick = () => { if (status && !status.live) { status.position = time; statusAt = Date.now(); control('seek', Math.floor(time)); } };
      nodes.push(b);
    });
  } else {
    nodes.push(el('div', 'lyrics-plain', d.plain));
  }
  nodes.push(el('div', 'credit', 'Songtext: LRCLIB' + (d.synced.length ? ' · Zeile antippen springt dorthin' : '')));
  body.replaceChildren(...nodes);
  lyricsLine = -1;
  followLyrics();
}

// Highlights the line being sung and keeps it in view.
function followLyrics() {
  if (($('lyricsSheet').hidden && !lyricsInPlayer()) || !lyricsData || !lyricsData.synced || !lyricsData.synced.length) return;
  const pos = livePosition() + 0.25;
  let index = -1;
  lyricsData.synced.forEach(([time], i) => { if (time <= pos) index = i; });
  if (index === lyricsLine) return;
  lyricsLine = index;
  const lines = $('lyricsBody').querySelectorAll('.lyric');
  lines.forEach((line, i) => { line.classList.toggle('on', i === index); line.classList.toggle('past', i < index); });
  if (index >= 0) {
    const box = lyricsInPlayer() ? $('lyricsBody') : null;
    if (box) box.scrollTo({top: lines[index].offsetTop - box.clientHeight / 2 + lines[index].offsetHeight / 2, behavior: 'smooth'});
    else lines[index].scrollIntoView({block: 'center', behavior: 'smooth'});
  }
}
setInterval(followLyrics, 300);

function openLyrics() {
  if (!status || !status.video_id) return toast('Songtexte gibt es nur für YouTube-Titel.', true);
  openSheet('lyricsSheet');
  if (lyricsFor !== status.video_id) loadLyrics(); else renderLyrics();
}

// In the full-screen player the lyrics can take the cover's place (swipe up on the
// cover, or the lyrics button); the same text as in the sheet, moved over.
const lyricsInPlayer = () => $('player').classList.contains('lyrics-mode');
function setLyricsMode(on) {
  if (on && (!status || !status.video_id)) return toast('Songtexte gibt es nur für YouTube-Titel.', true);
  $('player').classList.toggle('lyrics-mode', on);
  if (on) {
    $('npLyricsView').append($('lyricsBody'));
    if (lyricsFor !== status.video_id) loadLyrics(); else renderLyrics();
  } else {
    $('lyricsSheet').append($('lyricsBody'));
  }
  $('npLyrics').setAttribute('aria-pressed', on);
  lyricsLine = -1;
  followLyrics();
}
$('npLyricsClose').onclick = (e) => { e.stopPropagation(); setLyricsMode(false); };
