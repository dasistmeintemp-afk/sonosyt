import { $ } from './00-core.js';
import { settings } from './02-settings.js';

// ---- helpers ---------------------------------------------------------------

export async function api(path, body) {
  const res = await fetch(path, body ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  } : undefined);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

// Settings and search history are the same on every device: kept here and, a moment
// after each change, on the server too (see 35-sync.js for the way back).
const SYNCED = ['settings', 'recent'];
let pushTimer = null;

export function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) { return null; }
  if (SYNCED.includes(key)) {
    try { localStorage.setItem('prefsUpdated', String(Date.now())); } catch (e) { /* private mode */ }
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushPrefs, 800);
  }
}

export function pushPrefs() {
  api('/api/prefs', {settings: store('settings') || {}, recent: store('recent') || [],
                     updated: Number(store('prefsUpdated')) || Date.now()}).catch(() => {});
}

export function toast(text, error) {
  const t = $('toast');
  t.textContent = text;
  t.className = 'show' + (error ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, error ? 5000 : 2500);
}

let toastTimer;

export function fmt(seconds) {
  seconds = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}

export function fill(range) {
  const span = range.max - range.min;
  range.style.setProperty('--fill', (span > 0 ? (range.value - range.min) / span * 100 : 0) + '%');
}

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}

export function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

export const speaker = () => $('speaker').value;

export const isUrl = (text) => /^https?:\/\//i.test(text.trim());

const SKELETON = '<div class="skel"><i class="t"></i><div class="l"><i></i><i></i></div></div>'.repeat(6);

export const thumbUrl = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

export function buzz() { try { if (settings.haptics && navigator.vibrate) navigator.vibrate(10); } catch (e) {} }

export function loading(on) { $('searching').innerHTML = on ? SKELETON : ''; $('searching').hidden = !on; }
