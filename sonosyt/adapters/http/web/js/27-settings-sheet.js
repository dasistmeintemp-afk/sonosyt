// ---- settings sheet ---------------------------------------------------------------------------

function paintSettings() {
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
  $('setAutoplay').setAttribute('aria-checked', !!(status && status.autoplay));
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

function showInfo(info) {
  $('cacheInfo').textContent = `${info.cache.files} Titel, ${megabytes(info.cache.bytes)} von ${megabytes(info.cache.max_bytes)}`;
  const app = /sonosyt-app\/([\d.]+)/.exec(navigator.userAgent);
  $('about').textContent = `Server ${info.version} · yt-dlp ${info.ytdlp}` + (app ? ` · App ${app[1]}` : '');
}
