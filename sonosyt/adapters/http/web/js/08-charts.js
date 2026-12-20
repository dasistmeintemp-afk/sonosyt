import { $, state } from './00-core.js';
import { api, buzz, el, speaker, toast } from './01-helpers.js';
import { settings } from './02-settings.js';
import { loadLibrary, railSkeleton } from './07-library.js';
import { cardBadges, markCurrent, trackCard } from './14-track-rows.js';
import { play } from './16-playing.js';
import { refreshStatus } from './22-player.js';

// ---- charts: what is played most right now, found on YouTube by the server ----

let charts = {items: [], at: 0, polls: 0};
export async function loadCharts(force) {
  if (!force && Date.now() - charts.at < 30 * 60 * 1000 && !charts.items.some((i) => i.pending)) return renderCharts();
  if (!charts.at) { $('chartBox').hidden = false; $('charts').replaceChildren(...railSkeleton()); }
  try {
    const data = await api('/api/charts');
    charts = {...data, at: Date.now(), polls: force ? charts.polls + 1 : 0};
  } catch (e) { /* the rail just stays hidden */ }
  renderCharts();
  // the server is still looking songs up: come back for them a little later
  if (charts.items.slice(0, 12).some((i) => i.pending) && charts.polls < 12) {
    setTimeout(() => { if (state.view.kind === 'home' && !document.hidden) loadCharts(true); }, 6000);
  }
}

function chartCard(item) {
  let li;
  if (item.track) {
    li = trackCard(item.track);
    li.querySelector('.meta .title').textContent = item.title;
    li.querySelector('.meta .sub').textContent = item.artist;
  } else {   // not on YouTube yet: a tap searches for it
    li = el('li', 'track card waiting');
    const main = el('button', 'main');
    main.setAttribute('aria-label', `${item.title} – ${item.artist} abspielen`);
    const thumb = el('div', 'thumb');
    thumb.setAttribute('aria-hidden', 'true');
    if (item.art) { const img = el('img'); img.src = item.art; img.alt = ''; img.loading = 'lazy'; img.onerror = () => img.remove(); thumb.append(img); }
    thumb.append(el('div', 'veil'));
    main.append(thumb);
    main.onclick = () => playQuery(item.query, li);
    const foot = el('div', 'foot');
    const meta = el('div', 'meta');
    meta.append(el('div', 'title', item.title), el('div', 'sub', item.artist));
    foot.append(meta);
    li.append(main, foot);
  }
  li.classList.add('chart-card');
  if (!li.querySelector('.badges')) li.append(cardBadges(li.querySelector('.thumb')));
  li.querySelector('.badges').append(el('span', 'rank', String(item.rank)));
  const main = li.querySelector('.main');
  main.setAttribute('aria-label', `Platz ${item.rank}: ${main.getAttribute('aria-label')}`);
  return li;
}

function renderCharts() {
  const items = (charts.items || []).slice(0, 20);
  $('chartBox').hidden = !items.length;
  $('chartTitle').textContent = charts.title || 'Charts';
  $('charts').replaceChildren(...items.map(chartCard));
  $('chartPlay').disabled = !items.some((i) => i.track);
  if (items.length) $('welcome').hidden = true;
  markCurrent();
}

async function playQuery(query, row) {
  if (!speaker()) return toast('Kein Lautsprecher ausgewählt.', true);
  if (row) row.classList.add('busy');
  buzz();
  try {
    await api('/api/play', {speaker: speaker(), query, mode: settings.tap === 'queue' ? 'queue' : 'now'});
    toast(settings.tap === 'queue' ? 'Zur Warteschlange hinzugefügt' : `Spielt in ${speaker()}`);
  } catch (e) { toast(e.message, true); }
  if (row) row.classList.remove('busy');
  loadLibrary();
  refreshStatus();
}

$('chartPlay').onclick = () => {
  const ids = (charts.items || []).filter((i) => i.track).map((i) => i.track.id);
  play(ids, 'now');
};
