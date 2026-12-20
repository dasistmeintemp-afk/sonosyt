import { $, state } from './00-core.js';
import { api, buzz, el, fill, icon, speaker, thumbUrl, toast } from './01-helpers.js';
import { currentTab } from './04-tabs.js';
import { expandPlayer } from './05-navigation.js';
import { refreshStatus } from './22-player.js';

// ---- rooms tab ---------------------------------------------------------------------------

let overview = [];
export async function loadOverview() {
  try { overview = await api('/api/system'); } catch (e) { return; }
  renderOverview();
}

function roomCard(g) {
  const card = el('div', 'room-card' + (g.name === speaker() ? ' selected' : '') + (g.volume == null ? ' offline' : ''));
  const playing = g.state === 'PLAYING' || g.state === 'TRANSITIONING';
  const head = el('div', 'rc-head');
  const name = el('button', 'rc-name', g.name);
  if (g.members.length > 1) name.append(el('small', '', 'mit ' + g.members.filter((m) => m !== g.name).join(', ')));
  name.onclick = () => chooseRoom(g.name);
  const more = el('button', 'icon-btn');
  more.setAttribute('aria-label', `Räume und Klang für ${g.name}`);
  more.append(icon('tune'));
  more.onclick = () => { chooseRoom(g.name, true); $('openRooms').onclick(); };
  head.append(name, more);

  const now = el('button', 'rc-now');
  const art = el('div', 'rc-art');
  const cover = g.video_id ? thumbUrl(g.video_id) : g.album_art;
  if (cover) { const img = el('img'); img.src = cover; img.alt = ''; img.onerror = () => img.remove(); art.append(img); }
  if (cover && g.title) { card.classList.add('has-cover'); card.style.setProperty('--cover', `url("${cover}")`); }
  else art.append(icon('note'));
  const meta = el('div', 'rc-meta');
  meta.append(el('div', 'title', g.title || 'Nichts läuft'),
              el('div', 'sub', g.title ? (g.artist || '') : (g.volume == null ? 'Nicht erreichbar' : 'Bereit')));
  now.append(art, meta);
  now.onclick = () => { chooseRoom(g.name); if (g.title) expandPlayer(); };
  const toggle = el('button', 'rc-play');
  toggle.setAttribute('aria-label', playing ? `${g.name} pausieren` : `${g.name} abspielen`);
  toggle.append(icon(playing ? 'pause' : 'play'));
  toggle.disabled = !g.title;
  toggle.onclick = async () => {
    buzz();
    g.state = playing ? 'PAUSED_PLAYBACK' : 'PLAYING';
    renderOverview();
    try { await api('/api/control', {speaker: g.name, action: playing ? 'pause' : 'play'}); }
    catch (e) { toast(e.message, true); }
    setTimeout(loadOverview, 500);
  };
  const row = el('div', 'rc-now-row');
  row.style.display = 'flex'; row.style.alignItems = 'center'; row.style.gap = '8px';
  row.append(now, toggle);

  const vol = el('div', 'rc-vol');
  vol.append(icon(g.muted ? 'vol-off' : 'vol'));
  const slider = el('input'); slider.type = 'range'; slider.min = 0; slider.max = 100;
  slider.value = g.volume || 0; slider.disabled = g.volume == null;
  slider.setAttribute('aria-label', `Lautstärke ${g.name}`);
  const num = el('output', '', g.volume == null ? '–' : String(g.volume));
  fill(slider);
  slider.oninput = () => { num.textContent = slider.value; fill(slider); overviewTouched = Date.now(); };
  slider.onchange = async () => {
    try { await api('/api/control', {speaker: g.name, volume: Number(slider.value)}); }
    catch (e) { toast(e.message, true); }
    if (g.name === speaker()) { state.volumeTouched = 0; refreshStatus(); }
  };
  vol.append(slider, num);
  card.append(head, row, vol);
  return card;
}

let overviewTouched = 0;
function renderOverview() {
  if (Date.now() - overviewTouched < 2500) return;   // do not move a slider under the finger
  $('roomsEmpty').hidden = overview.length > 0;
  $('roomCards').replaceChildren(...overview.map(roomCard));
}

export function chooseRoom(name, quiet) {
  if (![...$('speaker').options].some((o) => o.value === name) || name === speaker()) return renderOverview();
  $('speaker').value = name;
  $('speaker').onchange();
  if (!quiet) toast(`${name} gewählt`);
  renderOverview();
}

$('pauseAll').onclick = async () => {
  buzz();
  try {
    const r = await api('/api/pauseall', {});
    toast(r.paused.length ? `Pausiert: ${r.paused.join(', ')}` : 'Es läuft gerade nichts.');
  } catch (e) { toast(e.message, true); }
  setTimeout(() => { loadOverview(); refreshStatus(); }, 400);
};
setInterval(() => { if (currentTab === 'rooms' && state.view.kind === 'home' && !document.hidden) loadOverview(); }, 3000);
