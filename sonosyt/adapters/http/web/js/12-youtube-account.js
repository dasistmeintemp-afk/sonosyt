import { $, state } from './00-core.js';
import { api, el, icon, isUrl, loading, store, thumbUrl, toast } from './01-helpers.js';
import { showTabContent } from './04-tabs.js';
import { closeSheet, enterResults, openSheet } from './05-navigation.js';
import {
  editPlaylist,
  emptyArt,
  greeting,
  loadForYou,
  loadLibrary,
  playlist,
  quickTile,
  renderContinue,
} from './07-library.js';
import { loadCharts } from './08-charts.js';
import { loadNewSongs, musicOnly, openArtist, paintFollow } from './11-radio-artists.js';
import { hideSuggest, search } from './13-search.js';
import { markCurrent, renderResults, trackCard, trackRow } from './14-track-rows.js';
import { renderPresets } from './33-presets.js';

// ---- optional YouTube sign-in ------------------------------------------------------------

export let ytConnected = false, ytLists = [], ytListsError = '';
export async function loadYoutube() {
  try { ytConnected = (await api('/api/youtube')).connected; } catch (e) { return; }
  $('ytState').textContent = ytConnected ? 'Verbunden – deine Listen stehen in der Bibliothek'
    : 'Optional: eigene Playlists, „Mag ich“, weniger Bot-Prüfungen';
  $('libYoutube').hidden = !ytConnected;
  if (!ytConnected && state.libFilter === 'youtube') { state.libFilter = 'playlists'; renderLibrary(); }
}

export async function loadYoutubeLists() {
  ytListsError = '';
  try { ytLists = await api('/api/youtube/lists'); }
  catch (e) { ytLists = []; ytListsError = e.message; }
  if (state.libFilter === 'youtube') renderLibrary();
}

async function openYoutubeList(l) {
  const seq = ++state.searchSeq;
  showTabContent(false);
  $('resultsBox').hidden = true;
  loading(true);
  window.scrollTo(0, 0);
  let found;
  try { found = await api('/api/search?limit=30&q=' + encodeURIComponent(l.url)); }
  catch (e) {
    if (seq !== state.searchSeq) return;
    loading(false); $('resultsBox').hidden = false;
    return toast(e.message, true);
  }
  if (seq !== state.searchSeq) return;
  state.view = {kind: 'search', term: l.url, more: true};
  state.results = found;
  showResults(l.title, found.length > 0);
  if (!found.length) toast('Diese Liste ist leer.');
}

function paintYoutubeSheet() {
  $('ytConnected').hidden = !ytConnected;
  $('ytSetup').hidden = ytConnected;
  $('ytText').value = '';
  $('ytFile').value = '';
}
$('openYt').onclick = () => { paintYoutubeSheet(); openSheet('ytSheet'); };
$('ytFile').onchange = async () => {
  const file = $('ytFile').files[0];
  if (file) $('ytText').value = await file.text();
};
$('ytSave').onclick = async () => {
  const text = $('ytText').value.trim();
  if (!text) return toast('Bitte cookies.txt auswählen oder einfügen.', true);
  $('ytSave').disabled = true;
  try {
    await api('/api/youtube/connect', {cookies: text});
    $('ytText').value = '';
    await loadYoutube();
    closeSheet();
    toast('YouTube-Konto verbunden');
    loadYoutubeLists();
  } catch (e) { toast(e.message, true); }
  $('ytSave').disabled = false;
};
$('ytDisconnect').onclick = async () => {
  try { await api('/api/youtube/disconnect', {}); } catch (e) { return toast(e.message, true); }
  ytLists = [];
  await loadYoutube();
  paintYoutubeSheet();
  toast('YouTube-Konto getrennt');
};

export function renderHome() {
  $('greeting').textContent = greeting();
  const seen = new Set();
  const picks = [...state.library.favorites, ...state.library.history]
    .filter((t) => !seen.has(t.id) && seen.add(t.id)).slice(0, 6);
  $('quick').hidden = picks.length < 2;
  $('quick').replaceChildren(...picks.map(quickTile));
  $('plBox').hidden = !state.library.playlists.length;
  $('playlists').replaceChildren(...state.library.playlists.map(playlistCard));
  $('favBox').hidden = !state.library.favorites.length;
  $('favorites').replaceChildren(...state.library.favorites.map(trackCard));
  const history = state.library.history.slice(0, 12);
  $('histBox').hidden = !history.length;
  $('history').replaceChildren(...history.map(trackCard));
  $('welcome').hidden = state.library.favorites.length > 0 || state.library.history.length > 0
    || state.library.playlists.length > 0 || !$('chartBox').hidden;
  renderContinue();
  loadForYou();
  loadCharts(false);
  loadNewSongs(false);

  const recent = store('recent') || [];
  $('recentBox').hidden = !recent.length;
  $('searchHint').hidden = recent.length > 0;
  $('recent').replaceChildren(...recent.map((term) => {
    const row = el('div', 'recent-row');
    const go = el('button', 'go');
    go.append(icon('history'), el('span', '', term));
    go.onclick = () => { $('q').value = term; search(); };
    const remove = el('button', 'icon-btn');
    remove.setAttribute('aria-label', `„${term}“ aus dem Suchverlauf entfernen`);
    remove.append(icon('close'));
    remove.onclick = () => { store('recent', (store('recent') || []).filter((t) => t !== term)); renderHome(); };
    row.append(go, remove);
    return row;
  }));
  renderPresets();
  renderLibrary();
  markCurrent();
}

state.libFilter = store('libFilter') || 'playlists';
export function renderLibrary() {
  document.querySelectorAll('#libFilters [data-lib]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.lib === state.libFilter);
  });
  let nodes = [], empty = '';
  if (state.libFilter === 'youtube') {
    const list = el('div', 'artist-list');
    list.append(...ytLists.map((l) => {
      const b = el('button', 'artist-row yt-row');
      const avatar = el('span', 'avatar');
      avatar.append(icon(l.id === 'LL' ? 'star' : l.id === 'WL' ? 'history' : 'queue'));
      const label = el('span', '', l.title);
      if (l.count) label.append(el('small', '', ` · ${l.count} Titel`));
      b.append(avatar, label);
      b.onclick = () => openYoutubeList(l);
      return b;
    }));
    if (ytLists.length) nodes = [list];
    empty = ytListsError || 'Lädt deine YouTube-Listen …';
  } else if (state.libFilter === 'artists') {
    const list = el('div', 'artist-list');
    list.append(...(state.library.artists || []).map((name) => {
      const b = el('button', 'artist-row');
      b.append(el('span', 'avatar', name.slice(0, 1).toUpperCase()), el('span', '', name));
      b.onclick = () => openArtist(name);
      return b;
    }));
    if ((state.library.artists || []).length) nodes = [list];
    empty = 'Du folgst noch keinem Künstler. Tippe in der Wiedergabe-Ansicht auf den Künstlernamen '
      + 'oder wähle im Menü eines Titels „Mehr von …“ – dort kannst du ihm folgen.';
  } else if (state.libFilter === 'playlists') {
    nodes = state.library.playlists.map(playlistRow);
    empty = 'Noch keine Playlists. Über die drei Punkte neben einem Titel legst du eine an.';
  } else {
    const tracks = state.libFilter === 'favorites' ? state.library.favorites : state.library.history;
    if (tracks.length) {
      const list = el('ul', 'tracklist');
      list.append(...tracks.map(trackRow));
      nodes = [list];
    }
    empty = state.libFilter === 'favorites'
      ? 'Noch keine Favoriten. Über die drei Punkte neben einem Titel merkst du ihn dir.'
      : 'Hier erscheint, was du zuletzt gehört hast.';
  }
  $('libList').replaceChildren(...nodes);
  $('libEmpty').replaceChildren(emptyArt(state.libFilter), el('p', '', empty));
  $('libEmpty').hidden = nodes.length > 0;
}
document.querySelectorAll('#libFilters [data-lib]').forEach((b) => {
  b.onclick = () => {
    state.libFilter = b.dataset.lib; store('libFilter', state.libFilter);
    if (state.libFilter === 'youtube') loadYoutubeLists();
    renderLibrary(); markCurrent();
  };
});

function mosaicFor(p) {
  const covers = p.tracks.slice(0, 4);
  const mosaic = el('div', 'mosaic' + (covers.length < 4 ? ' one' : ''));
  const shown = covers.length < 4 ? covers.slice(0, 1) : covers;
  if (!shown.length) mosaic.append(icon('queue'));
  shown.forEach((t) => {
    const img = el('img'); img.src = thumbUrl(t.id); img.alt = ''; img.loading = 'lazy';
    img.onerror = () => img.remove();
    mosaic.append(img);
  });
  return mosaic;
}

const countText = (n) => (n === 1 ? '1 Titel' : `${n} Titel`);

function playlistRow(p) {
  const row = el('button', 'pl-row');
  row.setAttribute('aria-label', `Playlist ${p.name} öffnen`);
  const meta = el('div', 'meta');
  meta.append(el('div', 'title', p.name), el('div', 'sub', `Playlist · ${countText(p.tracks.length)}`));
  row.append(mosaicFor(p), meta);
  row.onclick = () => openPlaylist(p.name);
  return row;
}

function playlistCard(p) {
  const card = el('button', 'pl-card');
  card.setAttribute('aria-label', `Playlist ${p.name} öffnen`);
  card.append(mosaicFor(p), el('div', 'title', p.name), el('div', 'sub', countText(p.tracks.length)));
  card.onclick = () => openPlaylist(p.name);
  return card;
}

export function showHome() {
  state.searchSeq++;   // a search still on its way must not reopen the result list
  state.view = {kind: 'home'};
  state.results = [];
  $('q').value = '';
  $('clear').hidden = true;
  hideSuggest();
  $('resultsBox').hidden = true;
  loading(false);
  showTabContent($('noSpeakers').hidden);
  renderHome();
  loadLibrary();   // autoplay may have added to the history meanwhile
}

let heroKey = '';
export function paintHero() {
  let art = null, sub = '';
  if (state.view.kind === 'playlist') {
    const p = playlist(state.view.name);
    if (p) art = mosaicFor(p);
    sub = `Playlist · ${countText(state.results.length)}`;
  } else if (state.view.kind === 'related' && state.view.seed) {
    art = el('img'); art.src = thumbUrl(state.view.seed.id); art.alt = '';
    sub = `${countText(state.results.length)} · ähnlich wie „${state.view.seed.title}“`;
  } else if (state.view.kind === 'search') {
    sub = state.results.length === 1 ? '1 Treffer' : `${state.results.length} Treffer`;
  } else if (state.view.kind === 'artist') {
    art = el('div', 'artist-art', (state.view.name || '?').slice(0, 1).toUpperCase());
    sub = `Künstler · ${countText(state.results.length)}`;
  }
  const key = [state.view.kind, state.view.name, $('count').textContent, state.results.slice(0, 4).map((t) => t.id)].join('|');
  if (key !== heroKey) {
    heroKey = key;
    $('heroArt').replaceChildren(...(art ? [art] : []));
    $('heroArt').hidden = !art;
  }
  $('heroSub').textContent = sub;
}

export function showResults(label, withAll) {
  showTabContent(false);
  loading(false);
  $('count').textContent = label;
  $('all').hidden = !withAll;
  $('shuffleAll').hidden = !withAll;
  $('delPlaylist').hidden = state.view.kind !== 'playlist';
  $('musicOnly').hidden = !(state.view.kind === 'search' && !isUrl(state.view.term || ''));
  $('musicOnly').setAttribute('aria-pressed', musicOnly());
  $('musicOnly').textContent = 'Nur Musik';
  $('followArtist').hidden = state.view.kind !== 'artist';
  if (state.view.kind === 'artist') paintFollow();
  resetDelete();
  $('resultsBox').hidden = false;
  renderResults();
  paintHero();
  enterResults();
}

function openPlaylist(name) {
  const p = playlist(name);
  if (!p) return;
  state.searchSeq++;
  state.view = {kind: 'playlist', name};
  state.results = p.tracks;
  $('q').value = '';
  $('clear').hidden = true;
  showResults(name, p.tracks.length > 0);
  window.scrollTo(0, 0);
}

let deleteArmed = 0;
function resetDelete() { deleteArmed = 0; $('delPlaylist').textContent = 'Löschen'; }
$('delPlaylist').onclick = async () => {
  if (Date.now() - deleteArmed > 4000) {   // first tap arms, second tap deletes
    deleteArmed = Date.now();
    $('delPlaylist').textContent = 'Wirklich löschen?';
    return setTimeout(() => { if (Date.now() - deleteArmed >= 4000) resetDelete(); }, 4100);
  }
  const name = state.view.name;
  if (await editPlaylist(name, 'delete')) toast(`Playlist „${name}“ gelöscht`);
};
