import { $, state } from './00-core.js';
import { api, buzz, el, fill, icon, speaker, toast } from './01-helpers.js';
import { closeSheet, openSheet } from './05-navigation.js';
import { loadSpeakers } from './06-rooms.js';
import { refreshStatus } from './22-player.js';
import { loadOverview } from './32-rooms-tab.js';

// ---- rooms sheet ----------------------------------------------------------------------------

// The room picker: tick rooms, then "Übernehmen" applies all changes at once.
let picker = {rooms: [], chosen: new Set(), busy: false};

async function loadRooms() {
  let rooms = [];
  try { rooms = await api('/api/rooms?speaker=' + encodeURIComponent(speaker())); }
  catch (e) { return toast(e.message, true); }
  picker = {rooms, chosen: new Set(rooms.filter((r) => r.grouped || r.selected).map((r) => r.name)), busy: false};
  renderPicker();
}

function pickerChanges() {
  const join = picker.rooms.filter((r) => !r.grouped && !r.selected && picker.chosen.has(r.name)).map((r) => r.name);
  const leave = picker.rooms.filter((r) => r.grouped && !r.selected && !picker.chosen.has(r.name)).map((r) => r.name);
  return {join, leave};
}

function renderPicker() {
  $('rooms').replaceChildren(...picker.rooms.map(roomRow));
  const {join, leave} = pickerChanges();
  $('applyRooms').disabled = picker.busy || (!join.length && !leave.length);
  $('applyRooms').textContent = picker.busy ? 'Wird übernommen …' : 'Übernehmen';
  const others = picker.rooms.filter((r) => !r.selected);
  $('pickAll').hidden = !others.length;
  $('pickAll').textContent = others.every((r) => picker.chosen.has(r.name)) ? 'Nur dieser Raum' : 'Alle Räume';
  $('pickHint').textContent = others.length ? `Spielt in ${speaker()} – angehakte Räume hören mit.` : 'Nur ein Raum gefunden.';
}

$('pickAll').onclick = () => {
  const others = picker.rooms.filter((r) => !r.selected);
  const all = others.every((r) => picker.chosen.has(r.name));
  others.forEach((r) => (all ? picker.chosen.delete(r.name) : picker.chosen.add(r.name)));
  buzz();
  renderPicker();
};

$('applyRooms').onclick = async () => {
  const {join, leave} = pickerChanges();
  picker.busy = true;
  renderPicker();
  const failed = [];
  for (const [room, on] of [...join.map((r) => [r, true]), ...leave.map((r) => [r, false])]) {
    try { await api('/api/group', {speaker: speaker(), room, join: on}); }
    catch (e) { failed.push(room); toast(e.message, true); }
  }
  // Sonos takes a moment to regroup: wait until it reports the new grouping (up to ~5 s).
  for (let i = 0; i < 8; i++) {
    let rooms;
    try { rooms = await api('/api/rooms?speaker=' + encodeURIComponent(speaker())); } catch (e) { break; }
    const done = rooms.every((r) => r.selected || failed.includes(r.name) || r.grouped === picker.chosen.has(r.name));
    if (done) break;
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  await loadSpeakers(true);
  loadOverview();
  if (!failed.length) {
    const together = [...picker.chosen];
    toast(together.length > 1 ? `Spielt gemeinsam: ${together.join(', ')}` : `Spielt nur in ${speaker()}`);
    closeSheet();
  } else {
    loadRooms();
  }
};

export function openRoomPicker() {
  $('rooms').replaceChildren();
  $('applyRooms').disabled = true;
  openSheet('roomSheet');
  loadRooms();
}

function roomRow(room) {
  const chosen = picker.chosen.has(room.name);
  const row = el('div', 'room-row' + (chosen ? ' on' : '') + (chosen !== (room.grouped || room.selected) ? ' changed' : ''));
  const head = el('button', 'head');
  const check = el('span', 'check'); check.append(icon('check'));
  head.append(check, el('span', '', room.name));
  head.disabled = room.selected || picker.busy;
  head.setAttribute('aria-pressed', chosen);
  head.setAttribute('aria-label', room.selected ? `${room.name} (spielt)` : `${room.name} ${chosen ? 'nicht mithören lassen' : 'mithören lassen'}`);
  head.onclick = () => {
    if (chosen) picker.chosen.delete(room.name); else picker.chosen.add(room.name);
    buzz();
    renderPicker();
  };
  const vol = el('div', 'vol');
  const slider = el('input'); slider.type = 'range'; slider.min = 0; slider.max = 100;
  slider.value = room.volume; slider.setAttribute('aria-label', `Lautstärke ${room.name}`);
  const num = el('output', '', String(room.volume));
  fill(slider);
  slider.oninput = () => { num.textContent = slider.value; fill(slider); };
  slider.onchange = async () => {
    try {
      await api('/api/control', {speaker: room.name, volume: Number(slider.value), single: true});
    } catch (e) { toast(e.message, true); }
    state.volumeTouched = 0;
    refreshStatus();
  };
  vol.append(slider, num);

  // Tone controls, folded away behind the slider icon.
  const tune = el('button', 'tune');
  tune.setAttribute('aria-label', `Klang für ${room.name}`);
  tune.setAttribute('aria-expanded', 'false');
  tune.append(icon('tune'));
  const eq = el('div', 'eq-box');
  eq.hidden = true;
  const sendEq = async (change) => {
    try { await api('/api/eq', {room: room.name, ...change}); } catch (e) { toast(e.message, true); }
  };
  const eqLine = (label, key) => {
    const line = el('div', 'line');
    const range = el('input'); range.type = 'range'; range.min = -10; range.max = 10;
    range.value = room[key]; range.setAttribute('aria-label', `${label} ${room.name}`);
    const out = el('output', '', (room[key] > 0 ? '+' : '') + room[key]);
    fill(range);
    range.oninput = () => { out.textContent = (range.value > 0 ? '+' : '') + range.value; fill(range); };
    range.onchange = () => sendEq({[key]: Number(range.value)});
    line.append(el('span', '', label), range, out);
    return line;
  };
  const loudLine = el('div', 'line');
  const loud = el('button', 'switch');
  loud.setAttribute('role', 'switch');
  loud.setAttribute('aria-label', `Loudness ${room.name}`);
  loud.setAttribute('aria-checked', !!room.loudness);
  loud.onclick = () => {
    const on = loud.getAttribute('aria-checked') !== 'true';
    loud.setAttribute('aria-checked', on);
    sendEq({loudness: on});
  };
  loudLine.append(el('span', '', 'Loudness'), el('span', ''), loud);
  eq.append(eqLine('Bass', 'bass'), eqLine('Höhen', 'treble'), loudLine);
  tune.onclick = () => {
    eq.hidden = !eq.hidden;
    tune.setAttribute('aria-expanded', !eq.hidden);
  };

  const topLine = el('div', 'top-line');
  topLine.append(head, tune);
  row.append(topLine, vol, eq);
  return row;
}

$('openRooms').onclick = openRoomPicker;
