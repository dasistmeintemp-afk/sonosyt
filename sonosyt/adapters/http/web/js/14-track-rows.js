import { $, state } from './00-core.js';
import { api, el, fmt, icon, isUrl, thumbUrl, toast } from './01-helpers.js';
import { settings } from './02-settings.js';
import { closeSheet, openSheet } from './05-navigation.js';
import { applyLibrary, isFavorite } from './07-library.js';
import { artistOf, isTopic, musicOnly, openArtist, songTitle, textKey } from './11-radio-artists.js';
import { paintHero } from './12-youtube-account.js';
import { openMenu } from './15-track-menu.js';
import { play } from './16-playing.js';
import { isPlaying } from './22-player.js';

// ---- track rows ---------------------------------------------------------------------

export function trackRow(t) {
  const li = el('li', 'track');
  li.dataset.id = t.id;
  const main = el('button', 'main');
  const thumb = el('div', 'thumb' + (t.song || isTopic(t) ? ' square' : ''));
  thumb.setAttribute('aria-hidden', 'true');   // the title and artist name the button
  thumb.append(...thumbParts(t));
  const meta = el('div', 'meta');
  const sub = el('div', 'sub');
  if (isFavorite(t.id)) { const mark = el('span', 'fav'); mark.append(icon('star')); sub.append(mark); }
  sub.append(artistOf(t));
  meta.append(el('div', 'title', songTitle(t)), sub);
  main.append(thumb, meta);
  main.onclick = () => play([t.id], settings.tap === 'queue' ? 'queue' : 'now', li);
  const add = el('button', 'icon-btn');
  add.setAttribute('aria-label', `${t.title} zur Warteschlange hinzufügen`);
  add.append(icon('plus'));
  add.onclick = () => play([t.id], 'queue', li);
  const more = el('button', 'icon-btn');
  more.setAttribute('aria-label', `Weitere Aktionen für ${t.title}`);
  more.append(icon('more'));
  more.onclick = () => openMenu(t, li);
  li.append(main, add, more);
  return li;
}

// Cards are square: a sharper (wide) picture, cropped to its middle.
export function thumbParts(t, big) {
  const img = el('img'); img.alt = ''; img.loading = 'lazy';
  img.src = big ? `https://i.ytimg.com/vi/${t.id}/hq720.jpg` : thumbUrl(t.id);
  img.onerror = () => { if (big && !img.dataset.small) { img.dataset.small = 1; img.src = thumbUrl(t.id); } else img.remove(); };
  const parts = [img, el('div', 'veil')];
  if (t.live) parts.push(el('span', 'dur live', 'LIVE'));
  else if (t.duration) parts.push(el('span', 'dur', fmt(t.duration)));
  return parts;
}

// Compact card for the home rails: cover on top, title below.
export function trackCard(t) {
  const li = el('li', 'track card');
  li.dataset.id = t.id;
  const main = el('button', 'main');
  main.setAttribute('aria-label', `${songTitle(t)} – ${artistOf(t)} abspielen`);
  const thumb = el('div', 'thumb');
  thumb.setAttribute('aria-hidden', 'true');   // the title and artist name the button
  thumb.append(...thumbParts(t, true));
  main.append(thumb);
  main.onclick = () => play([t.id], settings.tap === 'queue' ? 'queue' : 'now', li);
  const foot = el('div', 'foot');
  const meta = el('div', 'meta');
  meta.append(el('div', 'title', songTitle(t)), el('div', 'sub', artistOf(t)));
  const more = el('button', 'icon-btn');
  more.setAttribute('aria-label', `Weitere Aktionen für ${t.title}`);
  more.append(icon('more'));
  more.onclick = () => openMenu(t, li);
  foot.append(meta, more);
  li.append(main, foot, cardBadges(thumb));
  return li;
}

// A search split up as a music app does it: the artist as top hit, then songs, then videos.
function sectionHead(text) { return el('li', 'section-head', text); }

function topHit(term) {
  const songs = state.results.filter((t) => t.song || isTopic(t));
  if (!songs.length) return null;
  const name = artistOf(songs[0]), want = textKey(term), have = textKey(name);
  if (have.length < 3 || !(want.includes(have) || have.includes(want))) return null;
  const li = el('li', 'top-hit');
  const open = el('button', 'top-main');
  open.append(el('span', 'avatar', name.slice(0, 1).toUpperCase()));
  const text = el('span', 'top-text');
  text.append(el('b', '', name), el('small', '', 'Künstler'));
  open.append(text);
  open.onclick = () => openArtist(name);
  const go = el('button', 'pill primary', 'Ansehen');
  go.onclick = () => openArtist(name);
  li.append(open, go);
  return li;
}

export function renderResults() {
  const split = state.view.kind === 'search' && musicOnly() && !isUrl(state.view.term || '');
  const songs = split ? state.results.filter((t) => t.song || isTopic(t)) : [];
  const videos = split ? state.results.filter((t) => !(t.song || isTopic(t))) : state.results;
  if (split && songs.length && videos.length) {
    const top = topHit(state.view.term);
    $('results').replaceChildren(...(top ? [top] : []), sectionHead('Songs'), ...songs.map(trackRow),
                                 sectionHead('Videos und Sets'), ...videos.map(trackRow));
  } else {
    $('results').replaceChildren(...state.results.map(trackRow));
  }
  // rows come in one after another
  [...$('results').children].slice(0, 14).forEach((li, i) => { li.style.setProperty('--i', i); li.classList.add('appear'); });
  $('more').hidden = !(state.view.kind === 'search' && !state.view.more);
  $('savePlaylist').hidden = !(state.view.kind === 'search' && isUrl(state.view.term || '') && state.results.length > 1);
  if (state.view.kind === 'playlist') {
    $('count').textContent = state.view.name;
    paintHero();
    $('all').hidden = $('shuffleAll').hidden = !state.results.length;
    $('emptyList').hidden = state.results.length > 0;
  } else {
    $('emptyList').hidden = true;
  }
  markCurrent();
}

export function markCurrent() {
  const playing = isPlaying();
  document.querySelectorAll('.tracklist .track:not(.skel-card)').forEach((li) => {
    if (!li.querySelector('.veil')) return;
    const current = !!state.status && state.status.video_id === li.dataset.id;
    li.classList.toggle('current', current);
    li.classList.toggle('paused', current && !playing);
    const veil = li.querySelector('.veil');
    if (li.classList.contains('busy')) {
      if (!veil.querySelector('.spinner')) veil.replaceChildren(el('div', 'spinner'));
    } else if (current) {
      if (!veil.querySelector('.eq')) {
        const eq = el('div', 'eq'); eq.append(el('i'), el('i'), el('i'));
        veil.replaceChildren(eq);
      }
    } else {
      veil.replaceChildren();
    }
  });
}

$('more').onclick = async () => {
  const term = state.view.term;
  $('more').disabled = true;
  $('more').textContent = 'Lädt …';
  try {
    const found = await api('/api/search?limit=25&q=' + encodeURIComponent(term) + (musicOnly() ? '&music=1' : ''));
    if (state.view.kind === 'search' && state.view.term === term) {
      state.results = found;
      state.view.more = true;
      paintHero();
      renderResults();
    }
  } catch (e) { toast(e.message, true); }
  $('more').disabled = false;
  $('more').textContent = 'Mehr anzeigen';
};

// Asks for a playlist name in the sheet, then stores these tracks under it.
export function saveAsPlaylist(ids, heading) {
  if (!ids.length) return toast('Hier ist nichts zum Speichern.', true);
  $('menuTitle').textContent = heading;
  $('menuItems').hidden = true;
  $('plChooser').hidden = false;
  $('plLabel').textContent = 'Name der neuen Playlist';
  $('plChoices').replaceChildren();
  $('plName').value = '';
  $('plForm').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('plName').value.trim();
    if (!name) return;
    closeSheet();
    try {
      applyLibrary(await api('/api/playlist', {name, op: 'set', ids}));
      toast(`Playlist „${name}“ gespeichert (${ids.length} Titel)`);
    } catch (err) { toast(err.message, true); }
  };
  openSheet('menuSheet');
  setTimeout(() => $('plName').focus(), 250);
}
$('savePlaylist').onclick = () => saveAsPlaylist(state.results.map((t) => t.id), 'YouTube-Playlist speichern');

$('all').onclick = () => play(state.results.map((t) => t.id), 'now');
$('shuffleAll').onclick = () => {
  const ids = state.results.map((t) => t.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  play(ids, 'now');
};

// Length, rank and the like lie on a card's picture but are not part of its button
// (whose name is the title): a layer of their own over the picture.
export function cardBadges(thumb) {
  const badges = el('div', 'badges');
  badges.setAttribute('aria-hidden', 'true');
  badges.append(...thumb.querySelectorAll('.dur'));
  return badges;
}
