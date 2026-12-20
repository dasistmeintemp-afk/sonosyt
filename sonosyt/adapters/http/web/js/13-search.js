import { $, state } from './00-core.js';
import { api, el, icon, isUrl, loading, store, toast } from './01-helpers.js';
import { showTabContent } from './04-tabs.js';
import { leaveResults } from './05-navigation.js';
import { musicOnly } from './11-radio-artists.js';
import { showHome, showResults } from './12-youtube-account.js';

// ---- search ------------------------------------------------------------------------

function remember(term) {
  if (isUrl(term)) return;
  const recent = (store('recent') || []).filter((t) => t.toLowerCase() !== term.toLowerCase());
  recent.unshift(term);
  store('recent', recent.slice(0, 8));
}

state.searchSeq = 0;
export async function search() {
  const term = $('q').value.trim();
  $('clear').hidden = !term;
  clearTimeout(suggestTimer);   // a suggestion lookup still pending must not pop up later
  hideSuggest();
  suggestSeq++;
  if (!term) return leaveResults();
  $('q').blur();
  showTabContent(false);
  $('resultsBox').hidden = true;
  loading(true);
  const seq = ++state.searchSeq;
  let found;
  try {
    found = await api('/api/search?q=' + encodeURIComponent(term) + (musicOnly() ? '&music=1' : ''));
  } catch (e) {
    if (seq !== state.searchSeq) return;
    loading(false);
    if (state.view.kind === 'home') showHome(); else $('resultsBox').hidden = false;
    return toast(e.message, true);
  }
  if (seq !== state.searchSeq) return;   // a newer search or view has taken over
  if (!found.length) {
    loading(false);
    if (state.view.kind === 'home') { showHome(); $('q').value = term; $('clear').hidden = false; }
    else $('resultsBox').hidden = false;
    return toast('Nichts gefunden.', true);
  }
  remember(term);
  state.view = {kind: 'search', term, more: found.length < 10 || isUrl(term)};
  state.results = found;
  showResults(isUrl(term) ? (found.length > 1 ? 'YouTube-Playlist' : 'YouTube-Video') : term,
              isUrl(term) && found.length > 1);
  window.scrollTo(0, 0);
  return found;
}

export async function showRelated(t) {
  const seq = ++state.searchSeq;
  $('q').value = ''; $('clear').hidden = true;
  showTabContent(false);
  $('resultsBox').hidden = true;
  loading(true);
  window.scrollTo(0, 0);
  let found = [];
  try { found = await api('/api/related?id=' + encodeURIComponent(t.id)); }
  catch (e) { if (seq === state.searchSeq) toast(e.message, true); }
  if (seq !== state.searchSeq) return;
  if (!found.length) {
    loading(false);
    if (state.view.kind === 'home') showHome(); else $('resultsBox').hidden = false;
    return toast('Keine ähnlichen Titel gefunden.', true);
  }
  state.view = {kind: 'related', seed: t};
  state.results = found;
  showResults('Mix für dich', true);
}

// Suggestions while typing: matching earlier searches first, then YouTube's.
let suggestSeq = 0, suggestTimer;
export function hideSuggest() { $('suggest').hidden = true; }

async function updateSuggest() {
  const term = $('q').value.trim();
  if (term.length < 2 || isUrl(term)) return hideSuggest();
  const seq = ++suggestSeq;
  let remote = [];
  try { remote = await api('/api/suggest?q=' + encodeURIComponent(term)); } catch (e) {}
  if (seq !== suggestSeq || $('q').value.trim() !== term || document.activeElement !== $('q')) return;
  const lower = term.toLowerCase();
  const own = (store('recent') || []).filter((r) => r.toLowerCase().includes(lower) && r.toLowerCase() !== lower);
  const seen = new Set();
  const list = [...own.map((text) => ({text, own: true})), ...remote.map((text) => ({text}))]
    .filter((s) => !seen.has(s.text.toLowerCase()) && seen.add(s.text.toLowerCase()))
    .slice(0, 7);
  $('suggest').replaceChildren(...list.map((s) => {
    const b = el('button', 'suggestion');
    b.type = 'button';
    b.append(icon(s.own ? 'history' : 'search'), el('span', '', s.text));
    b.onpointerdown = (e) => e.preventDefault();   // keep the keyboard from flickering
    b.onclick = () => { $('q').value = s.text; search(); };
    return b;
  }));
  $('suggest').hidden = !list.length;
}

$('form').onsubmit = (e) => { e.preventDefault(); search(); };
$('q').oninput = () => {
  $('clear').hidden = !$('q').value;
  clearTimeout(suggestTimer);
  if (!$('q').value.trim()) { hideSuggest(); suggestSeq++; return; }
  suggestTimer = setTimeout(updateSuggest, 180);
};
$('q').onfocus = () => { if ($('q').value.trim()) updateSuggest(); };
$('clear').onclick = () => {
  $('q').value = ''; $('clear').hidden = true; hideSuggest(); suggestSeq++;
  if (state.view.kind === 'search') leaveResults();
  $('q').focus();
};
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.top')) { hideSuggest(); suggestSeq++; }
});
