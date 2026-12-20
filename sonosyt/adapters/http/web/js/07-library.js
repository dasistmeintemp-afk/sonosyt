// ---- library: favourites, history, playlists -------------------------------------

const isFavorite = (id) => library.favorites.some((t) => t.id === id);
const playlist = (name) => library.playlists.find((p) => p.name === name);

let libraryKey = '';
function applyLibrary(data) {
  const key = JSON.stringify(data);
  if (key === libraryKey) return;   // nothing new: leave lists and their scroll positions alone
  libraryKey = key;
  library = {favorites: [], history: [], playlists: [], ...data};
  if (view.kind === 'playlist') {
    const current = playlist(view.name);
    if (!current) return leaveResults();
    results = current.tracks;
    renderResults();
  } else if (view.kind !== 'home') {
    renderResults();
  }
  renderHome();
}

async function loadLibrary() {
  try { applyLibrary(await api('/api/library')); } catch (e) { /* keep what we have */ }
}

async function toggleFavorite(t) {
  const on = !isFavorite(t.id);
  try {
    applyLibrary(await api('/api/favorite', {id: t.id, favorite: on}));
    toast(on ? 'Zu den Favoriten hinzugefügt' : 'Aus den Favoriten entfernt');
  } catch (e) { toast(e.message, true); }
}

async function editPlaylist(name, op, t) {
  try {
    applyLibrary(await api('/api/playlist', {name, op, id: t && t.id}));
    return true;
  } catch (e) { toast(e.message, true); return false; }
}

function greeting() {
  const hour = new Date().getHours();
  return hour >= 5 && hour < 11 ? 'Guten Morgen' : hour >= 11 && hour < 18 ? 'Guten Tag' : 'Guten Abend';
}

// Small tile for the quick-pick grid at the top of Start.
function quickTile(t) {
  const li = el('li', 'track');
  li.dataset.id = t.id;
  const main = el('button', 'main');
  main.setAttribute('aria-label', `${t.title} abspielen`);
  const thumb = el('div', 'thumb');
  thumb.append(...thumbParts(t));
  const meta = el('div', 'meta');
  meta.append(el('div', 'title', songTitle(t)));
  main.append(thumb, meta);
  main.onclick = () => play([t.id], settings.tap === 'queue' ? 'queue' : 'now', li);
  li.oncontextmenu = (e) => { e.preventDefault(); openMenu(t, li); };   // long press
  li.append(main);
  return li;
}

function restartAnimation(node, name) {
  node.classList.remove(name);
  void node.offsetWidth;   // so the same animation can play again
  node.classList.add(name);
}

// A small drawing for empty lists: a record with notes, in the accent colour.
function emptyArt(kind) {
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
function renderContinue() {
  const items = (library.continue || []).slice(0, 10);
  $('contBox').hidden = !items.length;
  $('continue').replaceChildren(...items.map((t) => {
    const card = trackCard(t);
    const thumb = card.querySelector('.thumb');
    const bar = el('div', 'progress');
    const fill = el('i');
    fill.style.width = Math.min(100, (t.position / t.duration) * 100).toFixed(1) + '%';
    bar.append(fill);
    thumb.append(bar);
    const dur = thumb.querySelector('.dur');
    if (dur) dur.textContent = `noch ${Math.max(1, Math.round((t.duration - t.position) / 60))} Min`;
    return card;
  }));
  markCurrent();
}

// Grey placeholder cards while a rail is still loading, so nothing jumps in later.
function railSkeleton(n = 4) {
  return Array.from({length: n}, () => {
    const li = el('li', 'track card skel-card');
    li.setAttribute('aria-hidden', 'true');
    li.append(el('div', 'thumb'), el('div', 'bar'), el('div', 'bar'));
    return li;
  });
}

// "Für dich": what YouTube would play after the most recent track. Fetched again
// only when that track changes, and at most every ten minutes.
let forYou = {seed: null, title: '', tracks: [], at: 0, busy: false};
async function loadForYou() {
  const seed = library.history[0];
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
  const known = new Set(library.history.slice(0, 12).map((t) => t.id));
  const tracks = forYou.tracks.filter((t) => !t.live && !known.has(t.id)).slice(0, 12);
  $('forYouBox').hidden = !tracks.length;
  $('forYouWhy').textContent = forYou.title ? `Passend zu „${songTitle({title: forYou.title, uploader: (library.history[0] || {}).uploader})}“` : '';
  $('forYou').replaceChildren(...tracks.map(trackCard));
  markCurrent();
}
