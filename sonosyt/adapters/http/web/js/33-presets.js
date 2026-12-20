import { $, state } from './00-core.js';
import { api, buzz, el, fill, icon, speaker, toast } from './01-helpers.js';
import { closeSheet, openSheet } from './05-navigation.js';
import { refreshStatus } from './22-player.js';
import { option, sourceText } from './28-alarms.js';
import { chooseRoom, loadOverview } from './32-rooms-tab.js';

// ---- presets ---------------------------------------------------------------------------

let presets = [], editingPreset = null;
export async function loadPresets() {
  try { presets = await api('/api/presets'); } catch (e) { presets = []; }
  renderPresets();
}

export function renderPresets() {
  const cards = presets.map((p) => {
    const card = el('button', 'preset');
    card.setAttribute('aria-label', `Voreinstellung ${p.name} starten`);
    card.append(el('b', '', p.name), el('small', '', `${sourceText(p.source)} · ${p.rooms.join(', ')}`));
    card.onclick = async () => {
      buzz();
      card.classList.add('busy');
      try {
        const r = await api('/api/presets', {op: 'run', id: p.id});
        toast(`${p.name}: ${r.playing}`);
        chooseRoom(r.speaker, true);
      } catch (e) { toast(e.message, true); }
      card.classList.remove('busy');
      setTimeout(() => { refreshStatus(); loadOverview(); }, 800);
    };
    card.oncontextmenu = (e) => { e.preventDefault(); editPreset(p); };   // long press edits
    return card;
  });
  if (presets.length) {
    const add = el('button', 'preset add');
    add.setAttribute('aria-label', 'Voreinstellung hinzufügen');
    add.append(icon('add'), el('span', '', 'Neu'));
    add.onclick = () => editPreset(null);
    cards.push(add);
    $('presets').replaceChildren(...cards);
  } else {
    const intro = el('button', 'preset-intro');
    intro.append(el('b', '', 'Erste Voreinstellung anlegen'),
                 el('small', '', 'Zum Beispiel: Playlist „Chill“ in Küche und Wohnzimmer, Lautstärke 15. Lange drücken bearbeitet sie später.'));
    intro.onclick = () => editPreset(null);
    $('presets').replaceChildren(intro);
  }
  $('presetBox').hidden = !presets.length && !state.library.favorites.length && !state.library.playlists.length;
}

export function fillSourceOptions(select, src) {
  const sources = [option('favorites', 'Favoriten')];
  state.library.playlists.forEach((p) => sources.push(option('playlist:' + p.name, 'Playlist: ' + p.name)));
  select.replaceChildren(...sources);
  const current = src.type === 'playlist' ? 'playlist:' + src.name : 'favorites';
  if (![...select.options].some((o) => o.value === current)) select.append(option(current, sourceText(src)));
  select.value = current;
}

export function sourceFromSelect(select, fallback) {
  const [type, ...rest] = select.value.split(':');
  const value = rest.join(':');
  if (type === 'playlist') return {type, name: value};
  return {type: 'favorites'};
}

function editPreset(p) {
  editingPreset = p ? {...p} : {name: '', rooms: [speaker()], source: {type: state.library.playlists.length ? 'playlist' : 'favorites',
                                    name: (state.library.playlists[0] || {}).name}, volume: null, shuffle: false};
  $('presetTitle').textContent = p ? 'Voreinstellung bearbeiten' : 'Neue Voreinstellung';
  $('prName').value = editingPreset.name;
  fillSourceOptions($('prSource'), editingPreset.source.type === 'playlist' && !editingPreset.source.name
    ? {type: 'favorites'} : editingPreset.source);
  $('prVol').value = editingPreset.volume == null ? 15 : editingPreset.volume;
  $('prVolNum').textContent = $('prVol').value; fill($('prVol'));
  $('prDelete').hidden = $('prRun').hidden = !p;
  paintPresetEditor();
  openSheet('presetSheet');
}

function paintPresetEditor() {
  const rooms = [...$('speaker').options].map((o) => o.value);
  editingPreset.rooms.forEach((r) => { if (!rooms.includes(r)) rooms.push(r); });
  $('prRooms').replaceChildren(...rooms.map((name) => {
    const b = el('button', 'pill', name);
    const index = editingPreset.rooms.indexOf(name);
    b.setAttribute('aria-pressed', index >= 0);
    if (index === 0 && editingPreset.rooms.length > 1) b.textContent = `${name} (spielt)`;
    b.onclick = () => {
      editingPreset.rooms = index >= 0 ? editingPreset.rooms.filter((r) => r !== name) : [...editingPreset.rooms, name];
      paintPresetEditor();
    };
    return b;
  }));
  const fixed = editingPreset.volume != null;
  $('prSetVol').setAttribute('aria-checked', fixed);
  $('prVolRow').hidden = !fixed;
  $('prShuffle').setAttribute('aria-checked', !!editingPreset.shuffle);
}

$('prSetVol').onclick = () => {
  editingPreset.volume = editingPreset.volume == null ? Number($('prVol').value) : null;
  paintPresetEditor();
};
$('prVol').oninput = () => { $('prVolNum').textContent = $('prVol').value; fill($('prVol')); editingPreset.volume = Number($('prVol').value); };
$('prShuffle').onclick = () => { editingPreset.shuffle = !editingPreset.shuffle; paintPresetEditor(); };

function presetFromEditor() {
  return {...editingPreset, name: $('prName').value, source: sourceFromSelect($('prSource'), editingPreset.source)};
}

$('prSave').onclick = async () => {
  try {
    presets = await api('/api/presets', {op: 'save', preset: presetFromEditor()});
    renderPresets();
    closeSheet();
    toast('Voreinstellung gespeichert');
  } catch (e) { toast(e.message, true); }
};
$('prRun').onclick = async () => {
  try {
    presets = await api('/api/presets', {op: 'save', preset: presetFromEditor()});
    const r = await api('/api/presets', {op: 'run', id: editingPreset.id});
    closeSheet();
    renderPresets();
    toast(`Spielt: ${r.playing}`);
    chooseRoom(r.speaker, true);
    setTimeout(refreshStatus, 800);
  } catch (e) { toast(e.message, true); }
};
$('prDelete').onclick = async () => {
  try { presets = await api('/api/presets', {op: 'delete', id: editingPreset.id}); renderPresets(); closeSheet(); toast('Voreinstellung gelöscht'); }
  catch (e) { toast(e.message, true); }
};
