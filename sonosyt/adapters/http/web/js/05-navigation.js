// ---- navigation: the back button closes sheets and leaves result lists --------

const here = () => (history.state && history.state.kind) || 'home';
const SHEETS = ['sheet', 'roomSheet', 'menuSheet', 'settingsSheet', 'lyricsSheet', 'alarmSheet', 'presetSheet', 'ytSheet', 'chapterSheet'];

function hideSheets() {
  SHEETS.forEach((id) => { $(id).hidden = true; });
  $('scrim').hidden = true;
  $('sleepChoices').hidden = true;
  document.body.classList.remove('sheet-open');
}

function openSheet(id) {
  hideSheets();
  $(id).hidden = $('scrim').hidden = false;
  document.body.classList.add('sheet-open');
  if (here() !== 'sheet') history.pushState({kind: 'sheet'}, '');
}

function closeSheet() {
  if (here() === 'sheet') history.back(); else hideSheets();
}

function enterResults() {
  if (here() !== 'results') history.pushState({kind: 'results'}, '');
}

function leaveResults() {
  if (here() === 'results') history.back(); else showHome();
}

function expandPlayer() {
  if ($('player').classList.contains('expanded') || docked()) return;
  $('player').classList.add('expanded');
  document.body.classList.add('player-open');
  history.pushState({kind: 'player'}, '');
  syncVideo();
  paintUpNext();
}

// Tablet or computer: the full-screen player stays open as a column on the right.
const wideScreen = matchMedia('(min-width: 1000px)');
const docked = () => document.body.classList.contains('docked');
function applyDock() {
  const on = wideScreen.matches;
  document.body.classList.toggle('docked', on);
  $('player').classList.toggle('docked', on);
  if (on) $('player').classList.add('expanded');
  else if (here() !== 'player') { $('player').classList.remove('expanded'); setLyricsMode(false); }
  syncVideo();
  if (typeof paintUpNext === 'function') paintUpNext();
}
wideScreen.addEventListener('change', applyDock);

function collapsePlayer() {
  if (docked()) return;
  if (lyricsInPlayer()) setLyricsMode(false);
  $('player').classList.remove('expanded');
  document.body.classList.remove('player-open');
  stopVideo();
}

// Runs fn once an open sheet and the full-screen player have been left - in one
// history step, so two separate "back"s cannot race each other.
function leavePlayer(fn) {
  const steps = (here() === 'sheet' ? 1 : 0) + ($('player').classList.contains('expanded') && !docked() ? 1 : 0);
  if (!steps) return fn();
  window.addEventListener('popstate', () => setTimeout(fn, 0), {once: true});
  history.go(-steps);
}

window.addEventListener('popstate', () => {
  if (here() !== 'fullscreen' && isFullscreen()) setFullscreen(false);
  hideSheets();
  if (here() !== 'player' && here() !== 'sheet' && here() !== 'fullscreen') collapsePlayer();
  if (here() === 'home' && view.kind !== 'home') showHome();
});

$('scrim').onclick = closeSheet;
document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = closeSheet; });
