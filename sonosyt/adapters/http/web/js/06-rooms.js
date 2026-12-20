import { $, state } from './00-core.js';
import { api, el, speaker, store, toast } from './01-helpers.js';
import { showTabContent } from './04-tabs.js';
import { refreshStatus } from './22-player.js';

// ---- rooms -------------------------------------------------------------------

let speakerList = [];

// "Familienzimmer +1" on the player's room button, a count on the mini player's.
export function paintGroupButtons() {
  const me = speakerList.find((s) => s.name === speaker());
  const extra = me ? Math.max(0, me.group.length - 1) : 0;
  $('npRoomsLabel').textContent = speaker() + (extra ? ` +${extra}` : '');
  $('npRoomsBtn').setAttribute('aria-label', `${$('npRoomsLabel').textContent} – Räume wählen und gruppieren`);
  $('npRoom').setAttribute('aria-label', `Spielt in ${speaker()} – Räume wählen`);
  $('miniGroupCount').textContent = String(extra + 1);
  $('miniGroupCount').hidden = !extra;
  $('miniGroup').setAttribute('aria-label', extra
    ? `${speaker()} und ${extra === 1 ? '1 weiterer Raum' : extra + ' weitere Räume'} – Räume wählen` : 'Räume wählen');
}

// Lets the Android app know which room its lock-screen controls belong to.
function tellApp() {
  try { if (window.SonosytApp && speaker()) window.SonosytApp.setSpeaker(speaker()); } catch (e) {}
}

export async function loadSpeakers(refresh) {
  let list = [];
  try {
    list = await api('/api/speakers' + (refresh ? '?refresh=1' : ''));
  } catch (e) { toast(e.message, true); }
  speakerList = list;
  const saved = speaker() || store('speaker');
  $('speaker').replaceChildren(...list.map((s) => {
    const o = el('option', '', s.group.length > 1 ? `${s.name} (+${s.group.length - 1})` : s.name);
    o.value = s.name;
    return o;
  }));
  if (list.some((s) => s.name === saved)) $('speaker').value = saved;
  $('noSpeakers').hidden = list.length > 0;
  showTabContent(list.length > 0 && state.view.kind === 'home');
  $('player').hidden = !list.length;
  tellApp();
  await refreshStatus();
}

$('speaker').onchange = () => {
  store('speaker', speaker());
  tellApp();
  state.status = null; state.volume = null;
  refreshStatus();
};
$('retry').onclick = () => loadSpeakers(true);
