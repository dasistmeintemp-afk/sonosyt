import { $, state } from './00-core.js';
import { api, buzz, el, fill, fmt, toast } from './01-helpers.js';
import { closeSheet, openSheet } from './05-navigation.js';
import { control } from './16-playing.js';
import { isPlaying, livePosition, paint } from './22-player.js';

// ---- chapters of long videos (DJ sets, concerts) -----------------------------------------

// eslint-disable-next-line no-var -- read by paint(), which may run before this module
export var LONG_VIDEO = 20 * 60;   // var: paint() may run before this line
// eslint-disable-next-line no-var -- read by paint(), which may run before this module
var chapters = {id: null, list: []};
export async function loadChapters(s) {
  if (chapters.id === s.video_id) return;
  chapters = {id: s.video_id, list: []};
  try {
    const r = await api(`/api/chapters?id=${encodeURIComponent(s.video_id)}&duration=${s.duration || 0}`);
    if (chapters.id === s.video_id) { chapters.list = r.chapters; paintChapter(); }
  } catch (e) { /* no chapters then */ }
}

function chapterIndex(pos) {
  let i = -1;
  chapters.list.forEach((c, n) => { if (c.start <= pos) i = n; });
  return i;
}

export function paintChapter() {
  const s = state.status;
  const show = !!(s && s.video_id === chapters.id && chapters.list.length);
  $('npChapter').hidden = !show;
  if (!show) return;
  const i = Math.max(0, chapterIndex(livePosition()));
  $('npChapterText').textContent = `Kapitel ${i + 1}/${chapters.list.length} · ${chapters.list[i].title}`;
  if (!$('chapterSheet').hidden) renderChapters();
}

// Little marks in the seek bar where chapters start; while dragging, the chapter's name.
export function paintChapterMarks() {
  const s = state.status;
  const marks = $('seekMarks');
  const show = !!(s && s.video_id === chapters.id && chapters.list.length && s.duration);
  const key = show ? chapters.id + s.duration : '';
  if (marks.dataset.key === key) return;
  marks.dataset.key = key;
  marks.querySelectorAll('i').forEach((i) => i.remove());
  if (!show) return;
  chapters.list.slice(1).forEach((c) => {
    const tick = el('i');
    tick.style.left = (c.start / s.duration * 100).toFixed(2) + '%';
    marks.append(tick);
  });
}

function showSeekTip(seconds) {
  const tip = $('seekTip');
  if (!state.status || state.status.video_id !== chapters.id || !chapters.list.length || !state.status.duration) { tip.hidden = true; return; }
  const i = Math.max(0, chapterIndex(seconds));
  tip.textContent = `${fmt(seconds)} · ${chapters.list[i].title}`;
  tip.style.left = Math.min(88, Math.max(12, seconds / state.status.duration * 100)).toFixed(1) + '%';
  tip.hidden = false;
}

function renderChapters() {
  const now = chapterIndex(livePosition());
  $('chapterList').replaceChildren(...chapters.list.map((c, i) => {
    const li = el('li');
    const b = el('button', i === now ? 'now' : '');
    b.append(el('time', '', fmt(c.start)), el('span', '', c.title));
    b.onclick = () => {
      buzz();
      if (state.status) { state.status.position = c.start; state.statusAt = Date.now(); }
      control('seek', c.start);
      closeSheet();
      toast(`Kapitel: ${c.title}`);
    };
    li.append(b);
    return li;
  }));
}

$('npChapter').onclick = (e) => {
  e.stopPropagation();
  renderChapters();
  openSheet('chapterSheet');
  const now = $('chapterList').querySelector('.now');
  if (now) now.scrollIntoView({block: 'center'});
};


$('toggle').onclick = () => {
  buzz();
  const next = isPlaying() ? 'pause' : 'play';
  if (state.status) { state.status.state = next === 'play' ? 'PLAYING' : 'PAUSED_PLAYBACK'; state.statusAt = Date.now(); }
  paint();
  control(next);
};
document.querySelectorAll('[data-action]').forEach((b) => { b.onclick = () => control(b.dataset.action); });

$('seek').oninput = () => {
  state.seeking = true; fill($('seek')); $('pos').textContent = fmt($('seek').value);
  showSeekTip(Number($('seek').value));
};
$('seek').addEventListener('change', () => { $('seekTip').hidden = true; });
$('seek').onchange = async () => {
  const target = Number($('seek').value);
  if (state.status) { state.status.position = target; state.statusAt = Date.now(); }
  state.seeking = false;
  await control('seek', target);
};




