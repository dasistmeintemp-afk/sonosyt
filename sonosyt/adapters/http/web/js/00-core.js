const $ = (id) => document.getElementById(id);

let results = [];
let view = {kind: 'home'};   // 'home' | 'search' | 'playlist' (+ name)
let library = {favorites: [], history: [], playlists: []};
let status = null;        // last /api/status answer
let statusAt = 0;         // when it arrived (ms)
let seeking = false;
let dragging = false;
let offline = 0;          // failed status polls in a row
const SKELETON = '<div class="skel"><i class="t"></i><div class="l"><i></i><i></i></div></div>'.repeat(6);
const thumbUrl = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
function buzz() { try { if (settings.haptics && navigator.vibrate) navigator.vibrate(10); } catch (e) {} }
function loading(on) { $('searching').innerHTML = on ? SKELETON : ''; $('searching').hidden = !on; }
let volume = null;        // what the slider shows; null until known
let volumeTouched = 0;    // ignore server values briefly after a local change
let volumeWanted = null, volumeSending = false;
