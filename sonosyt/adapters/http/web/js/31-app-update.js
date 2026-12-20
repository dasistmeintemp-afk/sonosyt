import { $, state } from './00-core.js';
import { api, buzz, el, store, toast } from './01-helpers.js';
import { bridge } from './02-settings.js';
import { selectTab } from './04-tabs.js';
import { renderHome } from './12-youtube-account.js';

// ---- app update hint ----------------------------------------------------------------------------

// The APK is installed by hand, so nothing updates it. Inside the app, compare its
// version with the newest release and offer the download.
const RELEASES = 'https://api.github.com/repos/dasistmeintemp-afk/sonosyt/releases/latest';

function versionNumber(text) {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(text || '');
  return m ? Number(m[1]) * 1e6 + Number(m[2]) * 1e3 + Number(m[3]) : 0;
}

const appVersion = () => { const ua = /sonosyt-app(?:\/([\d.]+))?/.exec(navigator.userAgent); return ua && (ua[1] || '0'); };

// The newest APK on GitHub; remembered for a while, unless ``force``.
async function latestApp(force) {
  let latest = store('latestApp');
  if (force || !latest || Date.now() - latest.checked > 3 * 3600 * 1000) {
    try {
      const release = await (await fetch(RELEASES, {cache: 'no-store'})).json();
      const apk = (release.assets || []).find((a) => /\.apk$/.test(a.name));
      if (!apk) return latest;
      latest = {tag: release.tag_name, url: apk.browser_download_url, checked: Date.now()};
      store('latestApp', latest);
    } catch (e) { return force ? null : latest; }
  }
  return latest;
}

function installApp(latest) {
  if (window.SonosytApp && window.SonosytApp.installUpdate) bridge('installUpdate', latest.url);
  else window.open(latest.url, '_blank');
}

export async function checkAppUpdate() {
  const current = appVersion();
  if (!current) return;
  const latest = await latestApp(false);
  if (!latest || versionNumber(latest.tag) <= versionNumber(current) || store('updateSkipped') === latest.tag) return;
  $('updateText').textContent = `Neue App-Version ${latest.tag.replace(/^app-v/, '')} verfügbar`;
  $('updateLink').href = latest.url;
  $('updateClose').onclick = () => { store('updateSkipped', latest.tag); $('update').hidden = true; };
  $('updateLink').textContent = window.SonosytApp && window.SonosytApp.installUpdate ? 'Aktualisieren' : 'Herunterladen';
  $('updateLink').onclick = (e) => {
    if (!(window.SonosytApp && window.SonosytApp.installUpdate)) return;   // plain browser: normal download
    e.preventDefault();
    bridge('installUpdate', latest.url);
  };
  $('update').hidden = false;
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAppUpdate(); });

// Settings: look for updates of the app and the server right now.
function updRow(title, text, action) {
  const row = el('div', 'set upd-row');
  const label = el('span', '', title);
  label.append(el('small', '', text));
  row.append(label);
  if (action) row.append(action);
  return row;
}

$('checkUpdates').onclick = async () => {
  buzz();
  $('checkUpdates').disabled = true;
  $('updState').textContent = 'Suche nach Updates …';
  const current = appVersion();
  const [server, app] = await Promise.all([
    api('/api/update').catch(() => null),
    current ? latestApp(true) : Promise.resolve(null),
  ]);
  const rows = [];
  if (current) {
    const tag = app && app.tag.replace(/^app-v/, '');
    if (!app) rows.push(updRow('App', `Version ${current} – GitHub gerade nicht erreichbar`));
    else if (versionNumber(app.tag) > versionNumber(current)) {
      const go = el('button', 'pill primary', 'Aktualisieren');
      go.onclick = () => { store('updateSkipped', null); installApp(app); };
      rows.push(updRow('App', `Version ${tag} verfügbar (installiert: ${current})`, go));
    } else rows.push(updRow('App', `Version ${current} – aktuell`));
  }
  if (!server || !server.latest) {
    rows.push(updRow('Server', `Version ${server ? server.current : '?'} – Prüfung gerade nicht möglich`));
  } else if (server.newer) {
    rows.push(updRow('Server', `Version ${server.latest} verfügbar (läuft: ${server.current}). In Unraid unter Docker bei sonosyt auf „Update“ bzw. „Apply Update“ tippen.`));
  } else rows.push(updRow('Server', `Version ${server.current} – aktuell`));
  $('updRows').replaceChildren(...rows);
  const any = rows.some((r) => /verfügbar/.test(r.textContent));
  $('updState').textContent = any ? 'Es gibt Neues' : 'Alles aktuell · eben geprüft';
  $('checkUpdates').disabled = false;
};

$('welcomeSearch').onclick = () => selectTab('search');
$('clearRecent').onclick = () => { store('recent', []); renderHome(); toast('Suchverlauf gelöscht'); };
document.querySelectorAll('[data-lib-link]').forEach((b) => {
  b.onclick = () => { state.libFilter = b.dataset.libLink; store('libFilter', state.libFilter); selectTab('library'); };
});
