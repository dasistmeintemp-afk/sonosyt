import { $, state } from './00-core.js';
import { el, icon, toast } from './01-helpers.js';
import { bridge } from './02-settings.js';
import { closeSheet, leavePlayer, openSheet } from './05-navigation.js';
import { editPlaylist, isFavorite, toggleFavorite } from './07-library.js';
import { artistOf, openArtist, songTitle, startRadio } from './11-radio-artists.js';
import { showRelated } from './13-search.js';
import { play } from './16-playing.js';

// ---- track menu -----------------------------------------------------------------------

function menuItem(name, label, action) {
  const b = el('button', 'menu-item');
  b.append(icon(name), el('span', '', label));
  b.onclick = action;
  return b;
}

async function shareLink(t) {
  const url = 'https://youtu.be/' + t.id;
  if (window.SonosytApp && window.SonosytApp.share) return bridge('share', t.title, url);
  try {
    if (navigator.share) return await navigator.share({title: t.title, url});
    await navigator.clipboard.writeText(url);
    toast('Link kopiert');
  } catch (e) { toast(url); }
}

export function openMenu(t, row, playlistsOnly) {
  $('plLabel').textContent = 'Playlist wählen';
  $('menuTitle').textContent = songTitle(t);
  const act = (fn) => () => { closeSheet(); fn(); };
  const items = [
    menuItem('play', 'Jetzt abspielen', act(() => play([t.id], 'now', row))),
    menuItem('next', 'Als Nächstes spielen', act(() => play([t.id], 'next', row))),
    menuItem('plus', 'Ans Ende der Warteschlange', act(() => play([t.id], 'queue', row))),
    menuItem(isFavorite(t.id) ? 'star' : 'star-o',
             isFavorite(t.id) ? 'Aus den Favoriten entfernen' : 'Zu den Favoriten',
             act(() => toggleFavorite(t))),
    menuItem('queue', 'Zu einer Playlist hinzufügen', () => {
      $('menuItems').hidden = true;
      $('plChooser').hidden = false;
    }),
    menuItem('radio', 'Radio zu diesem Titel starten', act(() => startRadio(t, row))),
    menuItem('note', `Mehr von ${artistOf(t)}`, () => leavePlayer(() => openArtist(artistOf(t)))),
    menuItem('history', 'Ähnliche Titel anzeigen', () => leavePlayer(() => showRelated(t))),
    menuItem('share', 'Link teilen', act(() => shareLink(t))),
    menuItem('open', 'In YouTube öffnen', act(() => {
      const a = el('a'); a.href = 'https://www.youtube.com/watch?v=' + t.id; a.target = '_blank';
      a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
    })),
  ];
  if (state.view.kind === 'playlist') {
    const name = state.view.name;
    items.push(menuItem('close', `Aus „${name}“ entfernen`, act(async () => {
      if (await editPlaylist(name, 'remove', t)) toast(`Aus „${name}“ entfernt`);
    })));
  }
  $('menuItems').replaceChildren(...items);
  $('menuItems').hidden = !!playlistsOnly;
  $('plChooser').hidden = !playlistsOnly;
  $('plName').value = '';
  const addTo = async (name) => {
    closeSheet();
    if (await editPlaylist(name, 'add', t)) toast(`Zu „${name.trim()}“ hinzugefügt`);
  };
  $('plChoices').replaceChildren(...state.library.playlists.map((p) => {
    const b = el('button', 'pill', p.name);
    b.onclick = () => addTo(p.name);
    return b;
  }));
  $('plForm').onsubmit = (e) => {
    e.preventDefault();
    if ($('plName').value.trim()) addTo($('plName').value);
  };
  openSheet('menuSheet');
}
