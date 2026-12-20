import { state } from './00-core.js';
import { api, pushPrefs, store } from './01-helpers.js';
import { applySettings, settings } from './02-settings.js';
import { renderHome } from './12-youtube-account.js';

// ---- settings and search history, the same on every device ----------------------------------
// The server keeps the newest of them; a device takes them over when it opens and
// when it comes back to the front, unless its own are newer (then it sends those).

async function pullPrefs() {
  let remote;
  try { remote = await api('/api/prefs'); } catch (e) { return; }
  const local = Number(store('prefsUpdated')) || 0;
  if (remote.updated > local) {
    try {   // straight into storage: taking them over is no change of this device's own
      localStorage.setItem('settings', JSON.stringify({...settings, ...remote.settings}));
      localStorage.setItem('recent', JSON.stringify(remote.recent));
      localStorage.setItem('prefsUpdated', String(remote.updated));
    } catch (e) { /* private mode: just this time */ }
    Object.assign(settings, remote.settings);
    applySettings();
    if (state.view.kind === 'home') renderHome();
  } else if (local > remote.updated) {
    pushPrefs();
  }
}

pullPrefs();
document.addEventListener('visibilitychange', () => { if (!document.hidden) pullPrefs(); });
