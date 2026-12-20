"""Favourites, playlists, history and per-room autoplay."""

from __future__ import annotations

from ..domain.prefs import normalize_prefs
from ..domain.track import watch_id
from .ports import AudioConverter, LibraryRepository
from .rooms import RoomService
from .tracks import TrackCatalog

PLAYLIST_OPS = ("add", "remove", "delete", "set")


class LibraryService:
    def __init__(self, repository: LibraryRepository, tracks: TrackCatalog, rooms: RoomService,
                 converter: AudioConverter | None = None):
        self.repository = repository
        self.tracks = tracks
        self.rooms = rooms
        self.converter = converter
        self.keep_favorites()

    def keep_favorites(self) -> None:
        """Favourites stay on the server for good (see AudioConverter.pin)."""
        if self.converter is not None:
            self.converter.pin([t["id"] for t in self.repository.snapshot()["favorites"]])

    def snapshot(self) -> dict:
        return {**self.repository.snapshot(), "continue": self.continue_listening()}

    def continue_listening(self, limit: int = 10) -> list[dict]:
        """Long videos (sets, concerts) begun but not finished, the latest first."""
        out = []
        for video_id, seconds in reversed(list(self.repository.positions().items())):
            track = self.tracks.known(video_id)
            if track and track.duration and 30 < seconds < track.duration - 60:
                out.append({**track.to_dict(), "position": seconds})
            if len(out) >= limit:
                break
        return out

    def set_favorite(self, video_id: str, on: bool = True) -> dict:
        self.repository.set_favorite(self.tracks.track(watch_id(str(video_id))), bool(on))
        self.keep_favorites()
        return self.snapshot()

    def prefs(self) -> dict:
        return self.repository.prefs()

    def set_prefs(self, prefs: dict) -> dict:
        """The newest wins: an older device does not overwrite what a newer one saved."""
        current = self.repository.prefs()
        incoming = normalize_prefs(prefs)
        if incoming["updated"] >= current["updated"]:
            self.repository.set_prefs(incoming)
        return self.repository.prefs()

    def backup(self) -> dict:
        return self.repository.export_all()

    def restore(self, data: dict) -> dict:
        """Replaces the library with a backup; its videos are known again at once."""
        self.repository.restore(data)
        self.tracks.remember(self.repository.tracks())
        self.keep_favorites()
        snap = self.snapshot()
        return {"favorites": len(snap["favorites"]), "playlists": len(snap["playlists"]),
                "artists": len(snap.get("artists", [])), "library": snap}

    def clear_history(self) -> dict:
        self.repository.clear_history()
        return self.snapshot()

    def edit_playlist(self, name: str, op: str = "add", video_id=None, ids=None) -> dict:
        if op == "add":
            self.repository.playlist_add(name, self.tracks.track(watch_id(str(video_id))))
        elif op == "remove":
            self.repository.playlist_remove(name, str(video_id))
        elif op == "delete":
            self.repository.playlist_delete(name)
        elif op == "set":
            if not isinstance(ids, list) or not ids:
                raise ValueError("ids must be a non-empty list")
            self.repository.playlist_set(name, [self.tracks.track(watch_id(str(i))) for i in ids[:500]])
        else:
            raise ValueError("op must be add, remove, delete or set")
        return self.snapshot()

    def set_autoplay(self, speaker: str, on: bool) -> dict:
        self.rooms.require(speaker)
        self.repository.set_autoplay(speaker, bool(on))
        return {"autoplay": self.repository.autoplay(speaker)}
