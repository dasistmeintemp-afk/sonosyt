import { $, state } from './00-core.js';
import { speaker } from './01-helpers.js';
import { markTab, selectTab } from './04-tabs.js';
import { applyDock, here } from './05-navigation.js';
import { loadSpeakers } from './06-rooms.js';
import { loadLibrary } from './07-library.js';
import { loadYoutube, loadYoutubeLists, renderHome, ytConnected } from './12-youtube-account.js';
import { search } from './13-search.js';
import { play } from './16-playing.js';
import { stopVideo } from './19-video.js';
import { paint, refreshStatus } from './22-player.js';
import { checkAppUpdate } from './31-app-update.js';
import { loadPresets } from './33-presets.js';

// ---- start -----------------------------------------------------------------------------------

if (/sonosyt-app/.test(navigator.userAgent)) $('setServer').hidden = false;
if (here() !== 'home') history.replaceState(null, '');  // a reload starts at the home view
markTab('home');
renderHome();
loadLibrary();
loadPresets();
applyDock();
loadYoutube().then(() => { if (ytConnected && state.libFilter === 'youtube') loadYoutubeLists(); });
checkAppUpdate();
setInterval(refreshStatus, 3000);
setInterval(() => { if (state.status && state.status.state === 'PLAYING' && !document.hidden) paint(); }, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopVideo();   // no hidden video eating data and battery
  else { refreshStatus(); loadLibrary(); }
});

(async () => {
  await loadSpeakers(false);
  const params = new URLSearchParams(location.search);
  const tab = params.get('tab');   // from the app's launcher shortcuts
  if (['search', 'library', 'home', 'rooms'].includes(tab) && !params.get('q')) {
    history.replaceState(null, '', location.pathname);
    selectTab(tab);
  }
  // Links shared from the phone app arrive as /?q=<link>.
  const shared = params.get('q');
  if (!shared) return;
  history.replaceState(null, '', location.pathname);
  markTab('search');
  $('q').value = shared;
  const found = await search();
  // One shared video and a chosen room: just play it.
  if (found && found.length === 1 && speaker()) {
    play([found[0].id], 'now', document.querySelector('#results .track'));
  }
})();
