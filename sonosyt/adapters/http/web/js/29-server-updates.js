import { api, toast } from './01-helpers.js';

// ---- server updates ------------------------------------------------------------------------

// After the server was updated (e.g. "Apply Update" in Unraid) the page reloads itself,
// so the new interface appears without anyone having to do anything.
let serverVersion = null;
export async function checkServerVersion() {
  try {
    const {version} = await api('/api/ping');
    if (serverVersion && version !== serverVersion && !document.querySelector('.sheet:not([hidden])')) {
      toast('sonosyt wurde aktualisiert – lade neu …');
      setTimeout(() => location.reload(), 800);
    }
    serverVersion = version;
  } catch (e) { /* still restarting */ }
}
checkServerVersion();
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkServerVersion(); });
