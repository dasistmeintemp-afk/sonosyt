"""Favourites, history, playlists, alarms and per-room settings in one JSON file.

Implements the LibraryRepository port.
"""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path

from ..domain.alarm import normalize_alarm
from ..domain.preset import normalize_preset
from ..domain.prefs import normalize_prefs
from ..domain.errors import UserError
from ..domain.track import Track

HISTORY_LIMIT = 50


def _valid(items, parse) -> list:
    """Each item parsed; one that is damaged or from an older version is skipped, not fatal."""
    out = []
    for item in items or []:
        try:
            out.append(parse(item))
        except (KeyError, TypeError, ValueError):
            continue
    return out


class Library:
    def __init__(self, path: str | os.PathLike):
        self.path = Path(path)
        self._lock = threading.Lock()
        self._favorites: list[Track] = []
        self._history: list[Track] = []
        self._autoplay: set[str] = set()
        self._playlists: dict[str, list[Track]] = {}
        self._positions: dict[str, int] = {}  # video id -> seconds, to resume long videos
        self._alarms: list[dict] = []
        self._presets: list[dict] = []
        self._artists: list[str] = []
        self._prefs: dict = {"settings": {}, "recent": [], "updated": 0}
        self._load()

    def _load(self) -> None:
        try:
            data = json.loads(self.path.read_text("utf-8"))
        except (OSError, ValueError):
            return
        if isinstance(data, dict):
            self._apply(data)

    def _apply(self, data: dict) -> None:
        """Take over a library as stored (or exported); damaged entries are skipped."""
        self._favorites = _valid(data.get("favorites"), Track.from_dict)
        self._history = _valid(data.get("history"), Track.from_dict)[:HISTORY_LIMIT]
        self._autoplay = {str(name) for name in data.get("autoplay") or []}
        self._artists = [str(a)[:80] for a in data.get("artists") or [] if str(a).strip()][:50]
        try:
            self._prefs = normalize_prefs(data.get("prefs") or {})
        except UserError:
            self._prefs = {"settings": {}, "recent": [], "updated": 0}
        positions = data.get("positions") if isinstance(data.get("positions"), dict) else {}
        self._positions = dict(_valid(positions.items(), lambda item: (str(item[0]), int(item[1]))))
        self._alarms = _valid(data.get("alarms"), normalize_alarm)
        self._presets = _valid(data.get("presets"), normalize_preset)
        self._playlists = {str(entry["name"]): _valid(entry.get("tracks"), Track.from_dict)
                           for entry in data.get("playlists") or []
                           if isinstance(entry, dict) and entry.get("name")}

    def _data(self) -> dict:
        return {
            "favorites": [t.to_dict() for t in self._favorites],
            "history": [t.to_dict() for t in self._history],
            "autoplay": sorted(self._autoplay),
            "playlists": self._playlist_dicts(),
            "positions": self._positions,
            "alarms": self._alarms,
            "presets": self._presets,
            "artists": self._artists,
            "prefs": self._prefs,
        }

    def _save(self) -> None:
        data = self._data()
        tmp = self.path.with_suffix(".tmp")
        try:
            tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), "utf-8")
            os.replace(tmp, self.path)
        except OSError:
            pass  # a read-only data directory must not break playback

    # -- settings shared by all devices ----------------------------------------------

    def prefs(self) -> dict:
        with self._lock:
            return json.loads(json.dumps(self._prefs))

    def set_prefs(self, prefs: dict) -> None:
        with self._lock:
            self._prefs = normalize_prefs(prefs)
            self._save()

    # -- backup ------------------------------------------------------------------

    def export_all(self) -> dict:
        with self._lock:
            return {"app": "sonosyt", "kind": "library", "version": 1, **json.loads(json.dumps(self._data()))}

    def restore(self, data: dict) -> None:
        if not isinstance(data, dict) or data.get("app") != "sonosyt" or data.get("kind") != "library":
            raise UserError("Das ist keine sonosyt-Bibliothek (Datei aus „Bibliothek sichern“ wählen).")
        with self._lock:
            self._apply(data)
            self._save()

    # -- favourites / history ----------------------------------------------

    def _playlist_dicts(self) -> list[dict]:
        return [
            {"name": name, "tracks": [t.to_dict() for t in tracks]}
            for name, tracks in self._playlists.items()
        ]

    def snapshot(self) -> dict:
        with self._lock:
            return {
                "favorites": [t.to_dict() for t in self._favorites],
                "history": [t.to_dict() for t in self._history],
                "playlists": self._playlist_dicts(),
                "artists": list(self._artists),
            }

    def tracks(self) -> list[Track]:
        with self._lock:
            out = self._favorites + self._history
            for tracks in self._playlists.values():
                out = out + tracks
            return out

    # -- playlists -------------------------------------------------------------

    @staticmethod
    def _playlist_name(name: str) -> str:
        name = " ".join(str(name).split())
        if not 1 <= len(name) <= 60:
            raise ValueError("Der Playlist-Name muss 1 bis 60 Zeichen lang sein.")
        return name

    def playlist_add(self, name: str, track: Track) -> None:
        """Append a track to a playlist, creating the playlist if needed."""
        name = self._playlist_name(name)
        with self._lock:
            tracks = self._playlists.setdefault(name, [])
            if all(t.id != track.id for t in tracks):
                tracks.append(track)
            self._save()

    def playlist_set(self, name: str, tracks: list[Track]) -> None:
        """Create or replace a playlist with these tracks (duplicates dropped)."""
        name = self._playlist_name(name)
        seen: set[str] = set()
        unique = [t for t in tracks if not (t.id in seen or seen.add(t.id))]
        with self._lock:
            self._playlists[name] = unique[:500]
            self._save()

    def playlist_remove(self, name: str, video_id: str) -> None:
        name = self._playlist_name(name)
        with self._lock:
            if name in self._playlists:
                self._playlists[name] = [t for t in self._playlists[name] if t.id != video_id]
                self._save()

    def playlist_delete(self, name: str) -> None:
        name = self._playlist_name(name)
        with self._lock:
            self._playlists.pop(name, None)
            self._save()

    def set_favorite(self, track: Track, on: bool) -> None:
        with self._lock:
            self._favorites = [t for t in self._favorites if t.id != track.id]
            if on:
                self._favorites.insert(0, track)
            self._save()

    def played(self, tracks: list[Track]) -> None:
        """Remember tracks as most recently played (newest first)."""
        if not tracks:
            return
        with self._lock:
            ids = {t.id for t in tracks}
            self._history = (tracks + [t for t in self._history if t.id not in ids])[
                :HISTORY_LIMIT
            ]
            self._save()

    def clear_history(self) -> None:
        with self._lock:
            self._history = []
            self._save()

    def recent_ids(self) -> set[str]:
        with self._lock:
            return {t.id for t in self._history}

    # -- alarms ------------------------------------------------------------------

    def alarms(self) -> list[dict]:
        with self._lock:
            return [dict(a) for a in self._alarms]

    def save_alarm(self, data: dict) -> dict:
        alarm = normalize_alarm(data)
        with self._lock:
            for i, old in enumerate(self._alarms):
                if old["id"] == alarm["id"]:
                    self._alarms[i] = alarm
                    break
            else:
                if len(self._alarms) >= 20:
                    raise ValueError("Höchstens 20 Wecker.")
                self._alarms.append(alarm)
            self._alarms.sort(key=lambda a: a["time"])
            self._save()
        return alarm

    def delete_alarm(self, alarm_id: str) -> None:
        with self._lock:
            self._alarms = [a for a in self._alarms if a["id"] != alarm_id]
            self._save()

    def disable_alarm(self, alarm_id: str) -> None:
        with self._lock:
            for alarm in self._alarms:
                if alarm["id"] == alarm_id:
                    alarm["enabled"] = False
            self._save()

    # -- presets -----------------------------------------------------------------

    def presets(self) -> list[dict]:
        with self._lock:
            return [dict(p) for p in self._presets]

    def save_preset(self, data: dict) -> dict:
        preset = normalize_preset(data)
        with self._lock:
            for i, old in enumerate(self._presets):
                if old["id"] == preset["id"]:
                    self._presets[i] = preset
                    break
            else:
                if len(self._presets) >= 24:
                    raise ValueError("Höchstens 24 Voreinstellungen.")
                self._presets.append(preset)
            self._save()
        return preset

    def delete_preset(self, preset_id: str) -> None:
        with self._lock:
            self._presets = [p for p in self._presets if p["id"] != preset_id]
            self._save()

    # -- resume positions ------------------------------------------------------

    def position(self, video_id: str) -> int:
        with self._lock:
            return self._positions.get(video_id, 0)

    def positions(self) -> dict[str, int]:
        """Where long videos were left, the most recently played last."""
        with self._lock:
            return dict(self._positions)

    def set_position(self, video_id: str, seconds: int) -> None:
        """Remember where a long video was left; 0 forgets it."""
        with self._lock:
            old = self._positions.get(video_id, 0)
            if seconds <= 0:
                if not old:
                    return
                del self._positions[video_id]
            else:
                if abs(seconds - old) < 20:
                    return  # not worth a write
                self._positions.pop(video_id, None)
                self._positions[video_id] = int(seconds)
                while len(self._positions) > 200:
                    self._positions.pop(next(iter(self._positions)))
            self._save()

    # -- followed artists ------------------------------------------------------

    def artists(self) -> list[str]:
        with self._lock:
            return list(self._artists)

    def set_follow(self, artist: str, on: bool) -> None:
        artist = " ".join(str(artist).split())[:80]
        if not artist:
            raise ValueError("Künstler fehlt.")
        with self._lock:
            self._artists = [a for a in self._artists if a.lower() != artist.lower()]
            if on:
                if len(self._artists) >= 50:
                    raise ValueError("Höchstens 50 Künstler.")
                self._artists.insert(0, artist)
            self._save()

    # -- autoplay ------------------------------------------------------------

    def autoplay(self, speaker: str) -> bool:
        with self._lock:
            return speaker in self._autoplay

    def autoplay_speakers(self) -> list[str]:
        with self._lock:
            return sorted(self._autoplay)

    def set_autoplay(self, speaker: str, on: bool) -> None:
        with self._lock:
            (self._autoplay.add if on else self._autoplay.discard)(speaker)
            self._save()

