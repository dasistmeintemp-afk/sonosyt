// Shared, changing state of the UI (several modules read and change it).
export const state = {};

export const $ = (id) => document.getElementById(id);

state.results = [];
state.view = {kind: 'home'};   // 'home' | 'search' | 'playlist' (+ name)
state.library = {favorites: [], history: [], playlists: []};
state.status = null;        // last /api/status answer
state.statusAt = 0;         // when it arrived (ms)
state.seeking = false;
state.dragging = false;
state.offline = 0;          // failed status polls in a row
state.volume = null;        // what the slider shows; null until known
state.volumeTouched = 0;    // ignore server values briefly after a local change
state.volumeWanted = null;
state.volumeSending = false;
