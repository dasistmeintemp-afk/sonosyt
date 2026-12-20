// ---- keyboard shortcuts (browser on a computer) -------------------------------------------------

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, select, textarea')) return;
  const keys = {
    ' ': () => $('toggle').onclick(),
    'ArrowUp': () => volume !== null && setVolume(volume + 2),
    'ArrowDown': () => volume !== null && setVolume(volume - 2),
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
