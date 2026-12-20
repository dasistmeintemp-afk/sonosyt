import { $, state } from './00-core.js';
import { api, el, icon, speaker, toast } from './01-helpers.js';
import { closeSheet, openSheet } from './05-navigation.js';
import { saveAsPlaylist } from './14-track-rows.js';
import { control } from './16-playing.js';
import { refreshStatus } from './22-player.js';

// ---- queue -------------------------------------------------------------------------------

let queueKey = '';
export async function loadQueue(fresh) {
  let items = [];
  try { items = await api('/api/queue?speaker=' + encodeURIComponent(speaker())); }
  catch (e) { return toast(e.message, true); }
  if (state.dragging) return;
  const current = state.status ? state.status.queue_position : 0;
  const key = JSON.stringify(items) + '|' + current;
  if (!fresh && key === queueKey) return;   // unchanged: keep the list (and its scroll) as it is
  queueKey = key;
  $('queueEmpty').hidden = items.length > 0;
  $('clearQueue').hidden = !items.length;
  $('queue').replaceChildren(...items.map((t, i) => {
    const li = el('li', 'track' + (i + 1 === current ? ' current' : ''));
    const main = el('button', 'main');
    main.setAttribute('aria-label', `${t.title} abspielen`);
    const thumb = el('div', 'thumb');
    thumb.append(icon('note'));
    if (t.album_art) {
      const img = el('img'); img.src = t.album_art; img.alt = ''; img.loading = 'lazy';
      img.onerror = () => img.remove();
      thumb.append(img);
    }
    const meta = el('div', 'meta');
    meta.append(el('div', 'title', t.title || 'Unbekannter Titel'), el('div', 'sub', t.artist));
    main.append(thumb, meta);
    main.onclick = () => control('play_index', i);
    const remove = el('button', 'icon-btn');
    remove.setAttribute('aria-label', `${t.title} aus der Warteschlange entfernen`);
    remove.append(icon('close'));
    remove.onclick = async () => { li.remove(); queueKey = ''; await control('remove', i); loadQueue(); };
    const handle = el('button', 'icon-btn handle');
    handle.setAttribute('aria-label', `${t.title} verschieben`);
    handle.append(icon('drag'));
    enableDrag(handle, li, i);
    li.append(main, remove, handle);
    return li;
  }));
  const now = $('queue').querySelector('.current');
  if (now && fresh) now.scrollIntoView({block: 'center'});
}

// Drag a queue row by its handle. The row follows the finger, a line shows where
// it will land, and the new order is sent when it is dropped. Rows are not moved
// in the page while dragging: that would make the browser drop the touch.
function enableDrag(handle, li, index) {
  handle.onpointerdown = (down) => {
    down.preventDefault();
    handle.setPointerCapture(down.pointerId);
    state.dragging = true;
    li.classList.add('dragging');
    const scroller = $('queue').closest('.body');
    const others = [...$('queue').children].filter((r) => r !== li);
    const startY = down.clientY, startScroll = scroller.scrollTop;
    let target = index;
    const clearMarks = () => others.forEach((r) => r.classList.remove('drop-before', 'drop-after'));
    handle.onpointermove = (move) => {
      const edge = scroller.getBoundingClientRect();
      if (move.clientY < edge.top + 48) scroller.scrollTop -= 14;
      else if (move.clientY > edge.bottom - 48) scroller.scrollTop += 14;
      li.style.transform = `translateY(${move.clientY - startY + scroller.scrollTop - startScroll}px)`;
      target = others.findIndex((r) => {
        const box = r.getBoundingClientRect();
        return move.clientY < box.top + box.height / 2;
      });
      if (target === -1) target = others.length;
      clearMarks();
      if (target !== index && others.length) {
        if (target < others.length) others[target].classList.add('drop-before');
        else others[others.length - 1].classList.add('drop-after');
      }
    };
    handle.onpointerup = handle.onpointercancel = async (up) => {
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
      clearMarks();
      li.classList.remove('dragging');
      li.style.transform = '';
      queueKey = '';
      if (up.type === 'pointerup' && target !== index) {
        // Show the new order at once; the speaker confirms it right after.
        $('queue').insertBefore(li, others[target] || null);
        await control('move', index, target);
      }
      state.dragging = false;
      await refreshStatus();
      loadQueue();
    };
  };
}

export function openQueue() {
  $('queue').replaceChildren();
  openSheet('sheet');
  loadQueue(true);
}
$('openQueue').onclick = openQueue;
$('saveQueue').onclick = async () => {
  let items = [];
  try { items = await api('/api/queue?speaker=' + encodeURIComponent(speaker())); } catch (e) {}
  saveAsPlaylist(items.filter((t) => t.video_id && !t.live).map((t) => t.video_id),
                 'Warteschlange als Playlist speichern');
};
$('clearQueue').onclick = async () => { await control('clear'); closeSheet(); toast('Warteschlange geleert'); };
