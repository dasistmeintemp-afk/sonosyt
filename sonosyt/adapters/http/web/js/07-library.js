import { $, state } from './00-core.js';
import { api, el, toast } from './01-helpers.js';
import { settings } from './02-settings.js';
import { leaveResults } from './05-navigation.js';
import { songTitle } from './11-radio-artists.js';
import { renderHome } from './12-youtube-account.js';
import { markCurrent, renderResults, thumbParts, trackCard } from './14-track-rows.js';
import { openMenu } from './15-track-menu.js';
import { play } from './16-playing.js';

// ---- library: favourites, history, playlists -------------------------------------

export const isFavorite = (id) => state.library.favorites.some((t) => t.id === id);
export const playlist = (name) => state.library.playlists.find((p) => p.name === name);

let libraryKey = '';
export function applyLibrary(data) {
  const key = JSON.stringify(data);
  if (key === libraryKey) return;   // nothing new: leave lists and their scroll positions alone
  libraryKey = key;
  state.library = {favorites: [], history: [], playlists: [], ...data};
  if (state.view.kind === 'playlist') {
    const current = playlist(state.view.name);
    if (!current) return leaveResults();
    state.results = current.tracks;
    renderResults();
  } else if (state.view.kind !== 'home') {
    renderResults();
  }
  renderHome();
}

export async function loadLibrary() {
  try { applyLibrary(await api('/api/library')); } catch (e) { /* keep what we have */ }
}

export async function toggleFavorite(t) {
  const on = !isFavorite(t.id);
  try {
    applyLibrary(await api('/api/favorite', {id: t.id, favorite: on}));
    toast(on ? 'Zu den Favoriten hinzugefügt' : 'Aus den Favoriten entfernt');
  } catch (e) { toast(e.message, true); }
}

export async function editPlaylist(name, op, t) {
  try {
    applyLibrary(await api('/api/playlist', {name, op, id: t && t.id}));
    return true;
  } catch (e) { toast(e.message, true); return false; }
}

export function greeting() {
  const hour = new Date().getHours();
  return hour >= 5 && hour < 11 ? 'Guten Morgen' : hour >= 11 && hour < 18 ? 'Guten Tag' : 'Guten Abend';
}

// Small tile for the quick-pick grid at the top of Start.
export function quickTile(t) {
  const li = el('li', 'track');
  li.dataset.id = t.id;
  const main = el('button', 'main');
  const thumb = el('div', 'thumb');
  thumb.setAttribute('aria-hidden', 'true');
  thumb.append(...thumbParts(t));
  const meta = el('div', 'meta');
  meta.append(el('div', 'title', songTitle(t)));
  main.append(thumb, meta);
  main.onclick = () => play([t.id], settings.tap === 'queue' ? 'queue' : 'now', li);
  li.oncontextmenu = (e) => { e.preventDefault(); openMenu(t, li); };   // long press
  li.append(main);
  return li;
}

export function restartAnimation(node, name) {
  node.classList.remove(name);
  void node.offsetWidth;   // so the same animation can play again
  node.classList.add(name);
}

// A small drawing for empty lists: a record with notes, in the accent colour.
export function emptyArt(kind) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 120 96');
  svg.setAttribute('class', 'empty-art');
  svg.setAttribute('aria-hidden', 'true');
  const shapes = {
    playlists: '<rect x="22" y="18" width="62" height="62" rx="12" class="a2"/><rect x="34" y="8" width="62" height="62" rx="12" class="a1"/><path d="M58 26v26a7 7 0 1 1-4-6.3V30l18-4v20a7 7 0 1 1-4-6.3V30z" class="fg"/>',
    favorites: '<circle cx="60" cy="48" r="36" class="a2"/><path d="M60 26l6.5 13.5 14.5 2-10.5 10 2.6 14.5L60 59l-13.1 7 2.6-14.5-10.5-10 14.5-2z" class="a1"/>',
    history: '<circle cx="60" cy="48" r="36" class="a2"/><circle cx="60" cy="48" r="24" class="a1"/><path d="M60 34v15l10 6" class="st"/>',
    artists: '<circle cx="60" cy="48" r="36" class="a2"/><circle cx="60" cy="40" r="12" class="a1"/><path d="M38 72c3-12 12-18 22-18s19 6 22 18" class="a1"/>',
    youtube: '<rect x="22" y="22" width="76" height="52" rx="16" class="a1"/><path d="M54 36l16 12-16 12z" class="fg"/>',
  };
  svg.innerHTML = (shapes[kind] || shapes.playlists) +
    '<path d="M100 14v12a4 4 0 1 1-2-3.4V16l8-2z" class="a1 note"/><path d="M14 60v10a3.5 3.5 0 1 1-2-3V62l7-2z" class="a2 note"/>';
  return svg;
}

// "Weiterhören": long videos begun but not finished, with how far they got.
export function renderContinue() {
  const items = (state.library.continue || []).slice(0, 10);
  $('contBox').hidden = !items.length;
  $('continue').replaceChildren(...items.map((t) => {
    const card = trackCard(t);
    const thumb = card.querySelector('.thumb');
    const bar = el('div', 'progress');
    const done = el('i');
    done.style.width = Math.min(100, (t.position / t.duration) * 100).toFixed(1) + '%';
    bar.append(done);
    thumb.append(bar);
    const dur = card.querySelector('.badges .dur');
    if (dur) dur.textContent = `noch ${Math.max(1, Math.round((t.duration - t.position) / 60))} Min`;
    card.querySelector('.main').setAttribute('aria-label', `${songTitle(t)} weiterhören`);
    return card;
  }));
  markCurrent();
}

// Grey placeholder cards while a rail is still loading, so nothing jumps in later.
export function railSkeleton(n = 4) {
  return Array.from({length: n}, () => {
    const li = el('li', 'track card skel-card');
    li.setAttribute('aria-hidden', 'true');
    li.append(el('div', 'thumb'), el('div', 'bar'), el('div', 'bar'));
    return li;
  });
}

// "Für dich": what YouTube would play after the most recent track. Fetched again
// only when that track changes, and at most every ten minutes.
const forYou = {seed: null, title: '', tracks: [], at: 0, busy: false};
export async function loadForYou() {
  const seed = state.library.history[0];
  if (!seed) { forYou.tracks = []; return renderForYou(); }
  const stale = forYou.seed !== seed.id && Date.now() - forYou.at > 10 * 60 * 1000;
  if ((forYou.seed === null || stale) && !forYou.busy) {
    forYou.busy = true;
    if (!forYou.tracks.length) { $('forYouBox').hidden = false; $('forYou').replaceChildren(...railSkeleton()); }
    try {
      forYou.tracks = await api('/api/related?id=' + encodeURIComponent(seed.id));
      forYou.seed = seed.id; forYou.title = seed.title; forYou.at = Date.now();
    } catch (e) { /* keep what we had */ }
    forYou.busy = false;
  }
  renderForYou();
}

function renderForYou() {
  const known = new Set(state.library.history.slice(0, 12).map((t) => t.id));
  const tracks = forYou.tracks.filter((t) => !t.live && !known.has(t.id)).slice(0, 12);
  $('forYouBox').hidden = !tracks.length;
  $('forYouWhy').textContent = forYou.title ? `Passend zu „${songTitle({title: forYou.title, uploader: (state.library.history[0] || {}).uploader})}“` : '';
  $('forYou').replaceChildren(...tracks.map(trackCard));
  markCurrent();
}
