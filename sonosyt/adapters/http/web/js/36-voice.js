import { $ } from './00-core.js';
import { toast } from './01-helpers.js';
import { search } from './13-search.js';

// ---- search by voice ----------------------------------------------------------------------
// In the Android app the phone's speech recognition listens; in a browser that can,
// the Web Speech API. The words land in the search field and are searched at once.

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const inApp = () => !!(window.SonosytApp && window.SonosytApp.startVoiceSearch);
const mic = $('voice');
mic.hidden = !(inApp() || Recognition);

function listening(on) {
  mic.classList.toggle('listening', on);
  mic.setAttribute('aria-label', on ? 'Hört zu …' : 'Sprachsuche');
}

// Called by the Android app: the words, null when nothing was said, false without speech recognition.
export function heard(text) {
  listening(false);
  if (text === false) return toast('Auf diesem Handy gibt es keine Spracheingabe.', true);
  if (!text) return;
  $('q').value = text;
  search();
}
window.sonosytVoiceResult = heard;

mic.onclick = () => {
  if (mic.classList.contains('listening')) return;
  listening(true);
  if (inApp()) return window.SonosytApp.startVoiceSearch();
  const ask = new Recognition();
  ask.lang = 'de-DE';
  ask.interimResults = false;
  ask.maxAlternatives = 1;
  ask.onresult = (e) => heard(e.results[0][0].transcript);
  ask.onerror = (e) => {
    listening(false);
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Das Mikrofon ist nicht erlaubt.', true);
  };
  ask.onend = () => listening(false);
  try { ask.start(); } catch (e) { listening(false); }
};

// ---- picture-in-picture (Android app) -------------------------------------------------------
// The app reports when it shrinks into a small window; then only the video shows.
window.sonosytPip = (on) => document.documentElement.classList.toggle('pip', !!on);
