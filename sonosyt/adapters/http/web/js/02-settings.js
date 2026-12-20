// ---- settings (kept on this device) -----------------------------------------------------

const DEFAULTS = {theme: 'dark', accent: 'orange', video: true, videoOffset: 0, tap: 'now',
                  volStep: 2, haptics: true, chapterSkip: true};
const ACCENTS = {   // [on light, on dark]
  orange: ['#c2410c', '#f97316'], blue: ['#1d4ed8', '#60a5fa'], green: ['#15803d', '#4ade80'],
  violet: ['#6d28d9', '#a78bfa'], pink: ['#be185d', '#f472b6'],
};
let settings = {...DEFAULTS, ...(store('settings') || {})};
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

// Calls into the Android app, when the page runs inside it.
function bridge(name, ...args) {
  try { if (window.SonosytApp && window.SonosytApp[name]) window.SonosytApp[name](...args); } catch (e) {}
}
