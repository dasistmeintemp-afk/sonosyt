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

function sourceText(src) {
  return src.type === 'favorites' ? 'Favoriten' : src.type === 'playlist' ? src.name : 'Favoriten';
}

async function loadAlarms() {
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

function option(value, label) { const o = el('option', '', label); o.value = value; return o; }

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
  if (!library.favorites.length && !library.playlists.length) {
    return toast('Lege zuerst Favoriten oder eine Playlist an – die spielt der Wecker dann ab.', true);
  }
  editAlarm(null);
};

async function openSettingsSheet() {
  paintSettings();
  openSheet('settingsSheet');
  loadAlarms();
  try { showInfo(await api('/api/info')); } catch (e) { /* stays blank */ }
}

$('openSettings').onclick = openSettingsSheet;
function checkLine(state, title, detail) {
  const line = el('div', 'check-line' + (state === true ? '' : state === false ? ' bad' : ' unknown'));
  const text = el('span', '', title);
  text.append(el('small', '', detail));
  line.append(el('b', '', state === true ? '✓' : state === false ? '!' : '?'), text);
  return line;
}

$('runDiagnose').onclick = async () => {
  $('diagnosis').replaceChildren(checkLine(null, 'Prüfe …', 'Das dauert ein paar Sekunden.'));
  let d;
  try { d = await api('/api/diagnose?speaker=' + encodeURIComponent(speaker())); }
  catch (e) {
    return $('diagnosis').replaceChildren(checkLine(false, 'Prüfung fehlgeschlagen', e.message));
  }
  const fetched = d.fetched_ago === null ? null : true;
  const ago = d.fetched_ago === null ? '' : d.fetched_ago < 90 ? 'gerade eben'
    : d.fetched_ago < 5400 ? `vor ${Math.round(d.fetched_ago / 60)} Minuten`
    : `vor ${Math.round(d.fetched_ago / 3600)} Stunden`;
  $('diagnosis').replaceChildren(
    checkLine(d.youtube, 'Server → YouTube',
      d.youtube ? 'Der Server erreicht YouTube.' : 'Der Server kommt nicht ins Internet zu YouTube.'),
    checkLine(d.bot_protection, 'Bot-Schutz',
      d.bot_protection ? 'Der PO-Token-Dienst läuft – YouTube hält den Server nicht für einen Bot.'
        : 'Der PO-Token-Dienst läuft nicht. YouTube fragt dann eher „Bist du ein Bot?“ – Container neu starten oder ein YouTube-Konto hinterlegen.'),
    checkLine(d.speaker, `Server → ${speaker()}`,
      d.speaker ? 'Der Lautsprecher antwortet.' : 'Der Lautsprecher antwortet nicht (Port 1400).'),
    checkLine(fetched, `${speaker()} → Server`,
      fetched ? `Ein Lautsprecher hat zuletzt ${ago} Musik abgeholt.`
        : `Seit dem Start hat noch kein Lautsprecher Musik abgeholt. Bleibt das nach dem Abspielen so, blockiert eine Firewall den Weg zu ${d.stream_base}.`),
  );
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
window.sonosytUpdateState = (state) => {
  const text = {
    downloading: 'Update wird geladen … Android fragt gleich nach der Installation.',
    permission: 'Bitte „Aus dieser Quelle zulassen“ einschalten und zurückkehren – dann geht es weiter.',
    failed: 'Das Update konnte nicht geladen werden. Über „Herunterladen“ im Browser klappt es auch.',
  }[state];
  if (text) toast(text, state === 'failed');
  if (state === 'downloading') $('update').hidden = true;
  if (state === 'failed') { $('update').hidden = false; $('updateLink').textContent = 'Herunterladen'; $('updateLink').onclick = null; }
};
