import { $, state } from './00-core.js';
import { speaker, toast } from './01-helpers.js';
import { selectTab } from './04-tabs.js';
import { here } from './05-navigation.js';
import { control } from './16-playing.js';
import { isFullscreen, setFullscreen } from './20-fullscreen.js';
import { setVolume } from './23-volume.js';

// ---- keyboard shortcuts (browser on a computer) -------------------------------------------------

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, select, textarea')) return;
  const keys = {
    ' ': () => $('toggle').onclick(),
    'ArrowUp': () => state.volume !== null && setVolume(state.volume + 2),
    'ArrowDown': () => state.volume !== null && setVolume(state.volume - 2),
    'n': () => control('next'),
    'p': () => control('previous'),
    'm': () => $('muteBtn').onclick(),
    '/': () => { selectTab('search'); setTimeout(() => $('q').focus(), 80); },
    'f': () => { if ($('player').classList.contains('video')) setFullscreen(!isFullscreen()); else toast('Vollbild gibt es, während ein Video läuft.'); },
    'Escape': () => { if (here() === 'sheet' || here() === 'player' || here() === 'fullscreen') history.back(); },
  };
  const run = keys[e.key];
  if (run && speaker()) { e.preventDefault(); run(); }
});
