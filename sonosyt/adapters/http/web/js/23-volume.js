import { $, state } from './00-core.js';
import { api, buzz, fill, speaker, toast } from './01-helpers.js';
import { settings } from './02-settings.js';
import { control } from './16-playing.js';
import { paint } from './22-player.js';

// ---- volume ------------------------------------------------------------------------------

export function showVolume(value) {
  state.volume = value;
  $('volume').value = value;
  $('volNum').textContent = value;
  fill($('volume'));
}

async function sendVolume() {
  if (state.volumeSending) return;
  state.volumeSending = true;
  while (state.volumeWanted !== null) {
    const value = state.volumeWanted;
    state.volumeWanted = null;
    try { await api('/api/control', {speaker: speaker(), volume: value}); }
    catch (e) { toast(e.message, true); }
  }
  state.volumeSending = false;
}

export function setVolume(value) {
  if (!speaker()) return;
  showVolume(Math.max(0, Math.min(100, Math.round(value))));
  state.volumeTouched = Date.now();
  state.volumeWanted = state.volume;
  sendVolume();
}

$('volume').oninput = () => setVolume(Number($('volume').value));
$('muteBtn').onclick = () => {
  const mute = !(state.status && state.status.muted);
  buzz();
  if (state.status) state.status.muted = mute;
  paint();
  control('mute', mute ? 1 : 0);
};

let hudTimer;
// Called by the Android app when the phone's volume keys are pressed.
window.sonosytVolumeKey = (direction) => {
  if (state.volume === null || !speaker()) return;
  setVolume(state.volume + direction * (Number(settings.volStep) || 2));
  $('hudName').textContent = speaker();
  $('hudNum').textContent = state.volume;
  $('hudBar').style.width = state.volume + '%';
  $('hud').className = 'show';
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => { $('hud').className = ''; }, 1500);
};
