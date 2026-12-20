// ---- volume ------------------------------------------------------------------------------

function showVolume(value) {
  volume = value;
  $('volume').value = value;
  $('volNum').textContent = value;
  fill($('volume'));
}

async function sendVolume() {
  if (volumeSending) return;
  volumeSending = true;
  while (volumeWanted !== null) {
    const value = volumeWanted;
    volumeWanted = null;
    try { await api('/api/control', {speaker: speaker(), volume: value}); }
    catch (e) { toast(e.message, true); }
  }
  volumeSending = false;
}

function setVolume(value) {
  if (!speaker()) return;
  showVolume(Math.max(0, Math.min(100, Math.round(value))));
  volumeTouched = Date.now();
  volumeWanted = volume;
  sendVolume();
}

$('volume').oninput = () => setVolume(Number($('volume').value));
$('muteBtn').onclick = () => {
  const mute = !(status && status.muted);
  buzz();
  if (status) status.muted = mute;
  paint();
  control('mute', mute ? 1 : 0);
};

let hudTimer;
// Called by the Android app when the phone's volume keys are pressed.
window.sonosytVolumeKey = (direction) => {
  if (volume === null || !speaker()) return;
  setVolume(volume + direction * (Number(settings.volStep) || 2));
  $('hudName').textContent = speaker();
  $('hudNum').textContent = volume;
  $('hudBar').style.width = volume + '%';
  $('hud').className = 'show';
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => { $('hud').className = ''; }, 1500);
};
