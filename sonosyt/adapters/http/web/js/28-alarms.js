import { $, state } from './00-core.js';
import { api, el, fill, speaker, store, toast } from './01-helpers.js';
import { openSheet } from './05-navigation.js';
import { applyLibrary } from './07-library.js';
import { renderHome } from './12-youtube-account.js';
import { refreshStatus } from './22-player.js';
import { openSettingsSheet, showInfo } from './27-settings-sheet.js';
import { fillSourceOptions, sourceFromSelect } from './33-presets.js';

// ---- alarms ------------------------------------------------------------------------------

const DAY_NAMES = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
let alarms = [], editing = null;

function daysText(days) {
  const set = days.join(',');
  if (!days.length) return 'Einmalig';
  if (days.length === 7) return 'Täglich';
  if (set === '0,1,2,3,4') return 'Mo–Fr';
  if (set === '5,6') return 'Am Wochenende';
  return days.map((d) => DAY_NAMES[d]).join(', ');
}

export function sourceText(src) {
  return src.type === 'favorites' ? 'Favoriten' : src.type === 'playlist' ? src.name : 'Favoriten';
}

export async function loadAlarms() {
  try { alarms = await api('/api/alarms'); } catch (e) { alarms = []; }
  renderAlarms();
}

function renderAlarms() {
  $('alarmList').replaceChildren(...alarms.map((a) => {
    const row = el('div', 'alarm-row' + (a.enabled ? '' : ' off'));
    const open = el('button', 'open');
    open.setAttribute('aria-label', `Wecker ${a.time} bearbeiten`);
    open.append(el('div', 'when', a.time), el('div', 'sub', `${daysText(a.days)} · ${a.speaker} · ${sourceText(a.source)}`));
    open.onclick = () => editAlarm(a);
    const toggle = el('button', 'switch');
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-label', `Wecker ${a.time} ein oder aus`);
    toggle.setAttribute('aria-checked', a.enabled);
    toggle.onclick = async () => {
      try { alarms = await api('/api/alarms', {op: 'save', alarm: {...a, enabled: !a.enabled}}); renderAlarms(); }
      catch (e) { toast(e.message, true); }
    };
    row.append(open, toggle);
    return row;
  }));
}

export function option(value, label) { const o = el('option', '', label); o.value = value; return o; }

function editAlarm(alarm) {
  editing = alarm ? {...alarm} : {time: '07:00', days: [0, 1, 2, 3, 4], speaker: speaker(), volume: 20,
                                  fade: true, shuffle: false, enabled: true, source: {type: 'favorites'}};
  $('alarmTitle').textContent = alarm ? 'Wecker bearbeiten' : 'Neuer Wecker';
  $('alTime').value = editing.time;
  $('alRoom').replaceChildren(...[...$('speaker').options].map((o) => option(o.value, o.value)));
  if (![...$('alRoom').options].some((o) => o.value === editing.speaker)) $('alRoom').append(option(editing.speaker, editing.speaker));
  $('alRoom').value = editing.speaker;
  fillSourceOptions($('alSource'), editing.source);
  $('alVol').value = editing.volume; $('alVolNum').textContent = editing.volume; fill($('alVol'));
  $('alDelete').hidden = $('alTest').hidden = !alarm;
  paintAlarmEditor();
  openSheet('alarmSheet');
}

function paintAlarmEditor() {
  document.querySelectorAll('#alDays [data-d]').forEach((b) => {
    b.setAttribute('aria-pressed', editing.days.includes(Number(b.dataset.d)));
  });
  $('alDaysHint').textContent = editing.days.length ? daysText(editing.days) : 'Kein Tag gewählt: klingelt einmal, dann aus.';
  $('alFade').setAttribute('aria-checked', !!editing.fade);
  $('alShuffle').setAttribute('aria-checked', !!editing.shuffle);
}

document.querySelectorAll('#alDays [data-d]').forEach((b) => {
  b.onclick = () => {
    const d = Number(b.dataset.d);
    editing.days = editing.days.includes(d) ? editing.days.filter((x) => x !== d) : [...editing.days, d].sort();
    paintAlarmEditor();
  };
});
$('alFade').onclick = () => { editing.fade = !editing.fade; paintAlarmEditor(); };
$('alShuffle').onclick = () => { editing.shuffle = !editing.shuffle; paintAlarmEditor(); };
$('alVol').oninput = () => { $('alVolNum').textContent = $('alVol').value; fill($('alVol')); };

function alarmFromEditor(enable) {
  const source = sourceFromSelect($('alSource'), editing.source);
  return {...editing, time: $('alTime').value, speaker: $('alRoom').value, volume: Number($('alVol').value),
          source, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          enabled: enable ? true : editing.enabled !== false};
}

$('alSave').onclick = async () => {
  try {
    alarms = await api('/api/alarms', {op: 'save', alarm: alarmFromEditor(true)});   // saving switches it on
    toast(`Wecker ${$('alTime').value} gespeichert`);
    openSettingsSheet();
  } catch (e) { toast(e.message, true); }
};
$('alDelete').onclick = async () => {
  try { alarms = await api('/api/alarms', {op: 'delete', id: editing.id}); toast('Wecker gelöscht'); openSettingsSheet(); }
  catch (e) { toast(e.message, true); }
};
$('alTest').onclick = async () => {
  try {
    alarms = await api('/api/alarms', {op: 'save', alarm: alarmFromEditor()});
    const r = await api('/api/alarms', {op: 'test', id: editing.id});
    toast(`Test: ${r.playing}`);
    setTimeout(refreshStatus, 800);
  } catch (e) { toast(e.message, true); }
};
$('addAlarm').onclick = () => {
  if (!state.library.favorites.length && !state.library.playlists.length) {
    return toast('Lege zuerst Favoriten oder eine Playlist an – die spielt der Wecker dann ab.', true);
  }
  editAlarm(null);
};




$('setClearSearch').onclick = () => { store('recent', []); renderHome(); toast('Suchverlauf gelöscht'); };
$('setClearHistory').onclick = async () => {
  try { applyLibrary(await api('/api/history/clear', {})); toast('„Zuletzt gespielt“ geleert'); }
  catch (e) { toast(e.message, true); }
};
$('setClearCache').onclick = async () => {
  try {
    const info = await api('/api/cache/clear', {});
    showInfo(info);
    toast(info.removed === 1 ? '1 Titel aus dem Zwischenspeicher entfernt' : `${info.removed} Titel aus dem Zwischenspeicher entfernt`);
  } catch (e) { toast(e.message, true); }
};

// Progress of an in-app update, reported by the Android app.
window.sonosytUpdateState = (phase) => {
  const text = {
    downloading: 'Update wird geladen … Android fragt gleich nach der Installation.',
    permission: 'Bitte „Aus dieser Quelle zulassen“ einschalten und zurückkehren – dann geht es weiter.',
    failed: 'Das Update konnte nicht geladen werden. Über „Herunterladen“ im Browser klappt es auch.',
  }[phase];
  if (text) toast(text, phase === 'failed');
  if (phase === 'downloading') $('update').hidden = true;
  if (phase === 'failed') { $('update').hidden = false; $('updateLink').textContent = 'Herunterladen'; $('updateLink').onclick = null; }
};
