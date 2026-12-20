// ---- rooms -------------------------------------------------------------------

let speakerList = [];

// "Familienzimmer +1" on the player's room button, a count on the mini player's.
function paintGroupButtons() {
  const me = speakerList.find((s) => s.name === speaker());
  const extra = me ? Math.max(0, me.group.length - 1) : 0;
  $('npRoomsLabel').textContent = speaker() + (extra ? ` +${extra}` : '');
  $('miniGroupCount').textContent = String(extra + 1);
  $('miniGroupCount').hidden = !extra;
  $('miniGroup').setAttribute('aria-label', extra
    ? `${speaker()} und ${extra === 1 ? '1 weiterer Raum' : extra + ' weitere Räume'} – Räume wählen` : 'Räume wählen');
}

// Lets the Android app know which room its lock-screen controls belong to.
function tellApp() {
  try { if (window.SonosytApp && speaker()) window.SonosytApp.setSpeaker(speaker()); } catch (e) {}
}

async function loadSpeakers(refresh) {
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
  showTabContent(list.length > 0 && view.kind === 'home');
  $('player').hidden = !list.length;
  tellApp();
  await refreshStatus();
}

$('speaker').onchange = () => {
  store('speaker', speaker());
  tellApp();
  status = null; volume = null;
  refreshStatus();
};
$('retry').onclick = () => loadSpeakers(true);
