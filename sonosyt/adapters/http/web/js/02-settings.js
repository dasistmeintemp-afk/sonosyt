import { store } from './01-helpers.js';
import { applyTint } from './03-cover-colour.js';

// ---- settings (kept on this device) -----------------------------------------------------

const DEFAULTS = {theme: 'dark', accent: 'orange', video: true, videoOffset: 0, tap: 'now',
                  volStep: 2, haptics: true, chapterSkip: true};
const ACCENTS = {   // [on light, on dark]
  orange: ['#c2410c', '#f97316'], blue: ['#1d4ed8', '#60a5fa'], green: ['#15803d', '#4ade80'],
  violet: ['#6d28d9', '#a78bfa'], pink: ['#be185d', '#f472b6'],
};
// Whether the dark design shows (system setting or chosen); the cover colours follow it.
// eslint-disable-next-line no-var -- read by paint(), which may run before this module
export var darkMode = true;

export const settings = {...DEFAULTS, ...(store('settings') || {})};
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

// Calls into the Android app, when the page runs inside it.
export function bridge(name, ...args) {
  try { if (window.SonosytApp && window.SonosytApp[name]) window.SonosytApp[name](...args); } catch (e) {}
}

export function applySettings() {
  const root = document.documentElement;
  if (settings.theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', settings.theme);
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && darkQuery.matches);
  const accent = ACCENTS[settings.accent] || ACCENTS.orange;
  root.style.setProperty('--accent', accent[dark ? 1 : 0]);
  root.style.setProperty('--accent-text', dark ? '#14110b' : '#ffffff');
  darkMode = dark;
  applyTint();
  bridge('setDark', dark);
  bridge('setVolumeStep', Number(settings.volStep) || 2);
}

applySettings();
darkQuery.addEventListener('change', applySettings);
