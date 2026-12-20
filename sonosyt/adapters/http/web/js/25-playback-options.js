import { $, state } from './00-core.js';
import { api, speaker, toast } from './01-helpers.js';
import { control } from './16-playing.js';
import { refreshStatus } from './22-player.js';

// ---- playback options -----------------------------------------------------------------------

export function paintOptions() {
  const s = state.status || {};
  $('optCrossfade').setAttribute('aria-pressed', !!s.crossfade);
  $('optShuffle').setAttribute('aria-pressed', !!s.shuffle);
  $('optRepeat').setAttribute('aria-pressed', !!s.repeat);
  $('optRepeat').textContent = s.repeat === 2 ? 'Wiederholen: Titel' : s.repeat === 1 ? 'Wiederholen: alle' : 'Wiederholen';
  $('optAutoplay').setAttribute('aria-pressed', !!s.autoplay);
  $('optSleep').setAttribute('aria-pressed', s.sleep > 0);
  $('optSleep').textContent = s.sleep > 0 ? `Sleep-Timer: ${Math.ceil(s.sleep / 60)} min` : 'Sleep-Timer';
}

$('optShuffle').onclick = () => control('shuffle', state.status && state.status.shuffle ? 0 : 1);
$('optCrossfade').onclick = () => {
  const on = !(state.status && state.status.crossfade);
  if (state.status) state.status.crossfade = on;
  paintOptions();
  control('crossfade', on ? 1 : 0);
  toast(on ? 'Überblenden an' : 'Überblenden aus');
};
$('optRepeat').onclick = () => control('repeat', ((state.status ? state.status.repeat : 0) + 1) % 3);
$('optAutoplay').onclick = async () => {
  const on = !(state.status && state.status.autoplay);
  try {
    await api('/api/autoplay', {speaker: speaker(), on});
    toast(on ? 'Autoplay an: nach dem letzten Titel geht es mit passender Musik weiter' : 'Autoplay aus');
  } catch (e) { toast(e.message, true); }
  await refreshStatus();
};
$('optSleep').onclick = () => { $('sleepChoices').hidden = !$('sleepChoices').hidden; };
document.querySelectorAll('#sleepChoices button').forEach((b) => {
  b.onclick = async () => {
    const minutes = Number(b.dataset.min);
    $('sleepChoices').hidden = true;
    await control('sleep', minutes);
    toast(minutes ? `Wiedergabe stoppt in ${minutes} Minuten` : 'Sleep-Timer aus');
  };
});
