import { $, state } from './00-core.js';
import { api, speaker, thumbUrl } from './01-helpers.js';
import { artistOf, songTitle } from './11-radio-artists.js';
import { openQueue } from './24-queue.js';

// ---- "Als Nächstes" in the full-screen player ------------------------------------------------

// eslint-disable-next-line no-var -- read by paint(), which may run before this module
var upNext = {key: null};
export async function paintUpNext() {
  const s = state.status;
  const expanded = $('player').classList.contains('expanded');
  const pos = s && s.queue_position, len = s && s.queue_length;
  if (!expanded || !s || !s.title || !pos || !len || pos >= len) { $('npNext').hidden = true; return; }
  const key = [speaker(), s.video_id, pos, len].join('|');
  if (upNext.key === key) return;
  upNext.key = key;
  let queue = [];
  try { queue = await api('/api/queue?speaker=' + encodeURIComponent(speaker())); } catch (e) { return; }
  if (upNext.key !== key) return;
  const next = queue[pos];   // the queue is 0-based, the position 1-based
  $('npNext').hidden = !next;
  if (!next) return;
  const t = {title: next.title, uploader: next.artist, duration: 0};
  $('npNextText').textContent = `${songTitle(t)} · ${artistOf(t)}`;
  $('npNext').setAttribute('aria-label', `Als Nächstes ${$('npNextText').textContent} – Warteschlange öffnen`);
  $('npNextThumb').style.backgroundImage = next.video_id ? `url("${thumbUrl(next.video_id)}")` : '';
}
$('npNext').onclick = () => openQueue();
