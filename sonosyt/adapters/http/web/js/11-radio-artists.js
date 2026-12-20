import { $, state } from './00-core.js';
import { api, buzz, loading, speaker, store, toast } from './01-helpers.js';
import { settings } from './02-settings.js';
import { showTabContent } from './04-tabs.js';
import { loadLibrary, railSkeleton } from './07-library.js';
import { renderLibrary, showHome, showResults } from './12-youtube-account.js';
import { search } from './13-search.js';
import { markCurrent, trackCard } from './14-track-rows.js';
import { refreshStatus } from './22-player.js';

// ---- songs, radio, artists -------------------------------------------------------------

export const musicOnly = () => settings.allVideos !== true;
$('musicOnly').onclick = () => {
  settings.allVideos = musicOnly();
  store('settings', settings);
  buzz();
  search();
};

// Who sings it: an "Artist - Topic" channel names them, else an "Artist - Song" title does.
const CHANNEL_SUFFIX = /\s*-\s*topic$|\s*vevo$|\s*official$|\s*music$/i;
export const textKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
export const isTopic = (t) => /\s-\s*topic$/i.test(t.uploader || '');

// "Artist - Song": the part before " - " names the artist - for song-length uploads,
// or when it matches the channel (e.g. a long live set on the artist's own channel).
function artistInTitle(t) {
  if (!(t.title || '').includes(' - ')) return false;
  const left = textKey(t.title.split(' - ')[0]);
  const channel = textKey((t.uploader || '').replace(/vevo$/i, '').replace(CHANNEL_SUFFIX, ''));
  const matches = !!channel && !!left && (channel.includes(left) || left.includes(channel));
  return matches || !t.duration || t.duration <= 720;
}

export function artistOf(t) {
  const up = (t.uploader || '').trim();
  if (isTopic(t)) return up.replace(/\s*-\s*topic$/i, '');
  if (artistInTitle(t)) return t.title.split(' - ')[0].split(/\s+(?:feat\.?|ft\.?|x|&|,)\s+/i)[0].trim();
  return up.replace(/vevo$/i, '').replace(/\s*(official|music)$/i, '').trim() || up || 'Unbekannt';
}

const DECORATION = /\s*[([](?:official\s*)?(?:music\s*|lyrics?\s*|lyric\s*|hd\s*|4k\s*|hq\s*)?(?:video|audio|visuali[sz]er|clip|musikvideo|video\s*oficial|clip\s*officiel|lyrics?|hd|4k|hq|remastered(?:\s*\d{4})?)(?:\s*hd|\s*4k)?[)\]]|\s*\|\s*official.*$|\s+-\s+official\s+(?:music\s+)?video$/gi;

// The title as a music app shows it: no "Artist - " in front, no "(Official Video)".
export function songTitle(t) {
  let title = t.title || '';
  if (artistInTitle(t) && !isTopic(t)) title = title.split(' - ').slice(1).join(' - ');
  title = title.replace(DECORATION, '').replace(/^[\s|-]+|[\s|-]+$/g, '');
  return title || t.title || '';
}

export async function startRadio(t, row) {
  if (!speaker()) return toast('Kein Lautsprecher ausgewählt.', true);
  if (row) row.classList.add('busy');
  buzz();
  try {
    const r = await api('/api/radio', {speaker: speaker(), id: t.id});
    toast(`Radio gestartet – ${r.queued.length - 1} ähnliche Titel folgen, danach geht es weiter`);
  } catch (e) { toast(e.message, true); }
  if (row) row.classList.remove('busy');
  loadLibrary();
  refreshStatus();
}

const isFollowed = (name) => (state.library.artists || []).some((a) => a.toLowerCase() === String(name).toLowerCase());

export async function openArtist(name) {
  if (!name) return;
  const seq = ++state.searchSeq;
  $('q').value = ''; $('clear').hidden = true;
  showTabContent(false);
  $('resultsBox').hidden = true;
  loading(true);
  window.scrollTo(0, 0);
  let page;
  try { page = await api('/api/artist?name=' + encodeURIComponent(name)); }
  catch (e) {
    if (seq !== state.searchSeq) return;
    loading(false);
    if (state.view.kind === 'home') showHome(); else $('resultsBox').hidden = false;
    return toast(e.message, true);
  }
  if (seq !== state.searchSeq) return;
  if (!page.tracks.length) {
    loading(false);
    if (state.view.kind === 'home') showHome(); else $('resultsBox').hidden = false;
    return toast(`Keine Songs von ${name} gefunden.`, true);
  }
  state.view = {kind: 'artist', name: page.name};
  state.results = page.tracks;
  showResults(page.name, true);
}

export function paintFollow() {
  const on = isFollowed(state.view.name);
  $('followArtist').setAttribute('aria-pressed', on);
  $('followArtist').querySelector('span').textContent = on ? 'Folge ich' : 'Folgen';
  $('followArtist').querySelector('use').setAttribute('href', on ? '#i-check' : '#i-plus');
}

$('followArtist').onclick = async () => {
  const name = state.view.name, on = !isFollowed(name);
  buzz();
  try {
    const r = await api('/api/follow', {name, on});
    state.library.artists = r.artists;
    paintFollow();
    toast(on ? `Du folgst ${name} – neue Songs erscheinen auf „Start“` : `Du folgst ${name} nicht mehr`);
    newSongs.at = 0;
    renderLibrary();
  } catch (e) { toast(e.message, true); }
};

// "Neu von deinen Künstlern": the server looks them up in the background.
let newSongs = {items: [], at: 0, polls: 0};
export async function loadNewSongs(again) {
  if (!(state.library.artists || []).length) { newSongs = {items: [], at: 0, polls: 0}; return renderNewSongs(); }
  if (!again && Date.now() - newSongs.at < 15 * 60 * 1000) return renderNewSongs();
  try {
    const data = await api('/api/artists/new');
    newSongs = {...data, at: Date.now(), polls: again ? newSongs.polls + 1 : 0};
  } catch (e) { /* keep what we had */ }
  renderNewSongs();
  if ((newSongs.pending || []).length && newSongs.polls < 10) {
    setTimeout(() => { if (state.view.kind === 'home' && !document.hidden) loadNewSongs(true); }, 5000);
  }
}

function renderNewSongs() {
  const items = (newSongs.items || []).slice(0, 15);
  if (!items.length && (newSongs.pending || []).length) {
    $('newBox').hidden = false;
    return $('newSongs').replaceChildren(...railSkeleton());
  }
  $('newBox').hidden = !items.length;
  $('newSongs').replaceChildren(...items.map((t) => {
    const card = trackCard(t);
    card.querySelector('.meta .sub').textContent = t.artist || t.uploader || '';
    return card;
  }));
  markCurrent();
}
