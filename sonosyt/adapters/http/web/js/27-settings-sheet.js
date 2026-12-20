import { $, state } from './00-core.js';
import { api, buzz, el, speaker, store, toast } from './01-helpers.js';
import { applySettings, settings } from './02-settings.js';
import { openSheet } from './05-navigation.js';
import { applyLibrary } from './07-library.js';
import { alignVideo, syncVideo } from './19-video.js';
import { loadAlarms } from './28-alarms.js';
import { loadPresets } from './33-presets.js';

// ---- settings sheet ---------------------------------------------------------------------------

export function paintSettings() {
  document.querySelectorAll('[data-set]').forEach((group) => {
    group.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-pressed', String(settings[group.dataset.set]) === b.dataset.v);
    });
  });
  document.querySelectorAll('[data-toggle]').forEach((b) => {
    b.setAttribute('aria-checked', !!settings[b.dataset.toggle]);
  });
  const offset = Number(settings.videoOffset) || 0;
  $('offsetValue').textContent = (offset > 0 ? '+' : '') + offset.toFixed(1).replace('.', ',') + ' s';
  $('setAutoplay').setAttribute('aria-checked', !!(state.status && state.status.autoplay));
}

function setSetting(key, value) {
  settings[key] = value;
  store('settings', settings);
  applySettings();
  paintSettings();
  if (key === 'video' || key === 'videoOffset') { if (key === 'videoOffset') alignVideo(true); syncVideo(); }
}

document.querySelectorAll('[data-set] button').forEach((b) => {
  b.onclick = () => {
    const key = b.closest('[data-set]').dataset.set;
    setSetting(key, key === 'volStep' ? Number(b.dataset.v) : b.dataset.v);
  };
});
document.querySelectorAll('[data-toggle]').forEach((b) => {
  b.onclick = () => setSetting(b.dataset.toggle, !settings[b.dataset.toggle]);
});
$('offsetDown').onclick = () => setSetting('videoOffset', Math.max(-5, Math.round((settings.videoOffset - 0.5) * 2) / 2));
$('offsetUp').onclick = () => setSetting('videoOffset', Math.min(5, Math.round((settings.videoOffset + 0.5) * 2) / 2));
$('setAutoplay').onclick = async () => { await $('optAutoplay').onclick(); paintSettings(); };

function megabytes(bytes) {
  return bytes >= 1e9 ? (bytes / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.round(bytes / 1e6) + ' MB';
}

export function showInfo(info) {
  const kept = info.cache.pinned ? ` · ${info.cache.pinned} Favoriten fest gesichert` : '';
  $('cacheInfo').textContent = `${info.cache.files} Titel, ${megabytes(info.cache.bytes)} von ${megabytes(info.cache.max_bytes)}${kept}`;
  const app = /sonosyt-app\/([\d.]+)/.exec(navigator.userAgent);
  $('about').textContent = `Server ${info.version} · yt-dlp ${info.ytdlp}` + (app ? ` · App ${app[1]}` : '');
}

export async function openSettingsSheet() {
  paintSettings();
  openSheet('settingsSheet');
  loadAlarms();
  try { showInfo(await api('/api/info')); } catch (e) { /* stays blank */ }
}

function checkLine(ok, title, detail) {
  const line = el('div', 'check-line' + (ok === true ? '' : ok === false ? ' bad' : ' unknown'));
  const text = el('span', '', title);
  text.append(el('small', '', detail));
  line.append(el('b', '', ok === true ? '✓' : ok === false ? '!' : '?'), text);
  return line;
}

$('openSettings').onclick = openSettingsSheet;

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

// The whole way with real YouTube, run by the server; shows each step as it went.
$('runSelfTest').onclick = async () => {
  buzz();
  $('runSelfTest').disabled = true;
  $('selfTest').replaceChildren(el('div', 'hint', 'Selbsttest läuft … das dauert bis zu einer Minute.'));
  try {
    const report = await api('/api/selftest', {speaker: speaker()});
    $('selfTest').replaceChildren(
      el('div', 'check-summary', report.ok ? 'Alles in Ordnung.' : 'Etwas klemmt – siehe unten.'),
      ...report.steps.map((s) => checkLine(s.ok ? true : s.required ? false : null,
                                           `${s.name} · ${s.seconds.toLocaleString('de-DE')} s`, s.detail)));
  } catch (e) {
    $('selfTest').replaceChildren(checkLine(false, 'Selbsttest', e.message));
  }
  $('runSelfTest').disabled = false;
};

// Restoring a backup: pick the file, confirm with a second tap, then the server takes it over.
let restoreArmed = 0;
$('restoreLibrary').onclick = () => {
  if (Date.now() - restoreArmed < 5000) { $('restoreFile').click(); return; }
  restoreArmed = Date.now();
  toast('Ersetzt die jetzige Bibliothek – zum Auswählen der Datei noch einmal tippen.');
};
$('restoreFile').onchange = async () => {
  const file = $('restoreFile').files[0];
  $('restoreFile').value = '';
  restoreArmed = 0;
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); }
  catch (e) { return toast('Diese Datei lässt sich nicht lesen.', true); }
  try {
    const r = await api('/api/restore', {library: data});
    applyLibrary(r.library);
    toast(`Wiederhergestellt: ${r.favorites} Favoriten, ${r.playlists} Playlists, ${r.artists} Künstler`);
    loadAlarms();
    loadPresets();
  } catch (e) { toast(e.message, true); }
};

