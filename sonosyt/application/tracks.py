"""Finding videos and remembering their details."""

from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor

from ..domain.errors import MediaError
from ..domain.music import LONG_WANTED, artist_songs, by_artist, looks_like_song, music_only
from ..domain.playback import likely_picks
from ..domain.track import VIDEO_ID_RE, Track, watch_id
from .ports import AudioConverter, LibraryRepository, VideoCatalog


class TrackCatalog:
    """Search, related videos and suggestions, plus a memory of every video seen,
    so that playing by id needs no second trip to YouTube."""

    def __init__(self, catalog: VideoCatalog, converter: AudioConverter, library: LibraryRepository):
        self.catalog = catalog
        self.converter = converter
        self._known: dict[str, Track] = {}
        self._lock = threading.Lock()
        self.remember(library.tracks())

    def remember(self, tracks: list[Track]) -> None:
        with self._lock:
            for t in tracks:
                self._known[t.id] = t
            while len(self._known) > 2000:
                self._known.pop(next(iter(self._known)))

    def search(self, query: str, prefetch: bool = False, limit: int = 10, music: bool = False) -> list[Track]:
        """With ``music``, a search term finds songs only (links are taken as they are)."""
        term = query.strip()
        songs = music and not term.lower().startswith(("http://", "https://")) and not VIDEO_ID_RE.match(term)
        if songs:
            found = self._music_search(term, limit)
        else:
            found = self.catalog.lookup(query, limit)
        self.remember(found)
        if prefetch:
            # Convert the most likely picks already, so a tap starts at once.
            self.converter.prefetch(likely_picks(found))
        return found

    def _music_search(self, term: str, limit: int) -> list[Track]:
        """YouTube Music's songs together with YouTube's videos, asked at the same time.
        Songs first - unless the search is for sets or concerts ("boiler room", "live" ...)."""
        with ThreadPoolExecutor(2) as pool:
            songs = pool.submit(self.catalog.music_search, term, limit)
            videos = pool.submit(self.catalog.lookup, term, min(30, limit * 2))
            try:
                song_hits = songs.result()
            except MediaError:
                song_hits = []   # YouTube Music unavailable: YouTube alone still answers
            video_hits = music_only(videos.result(), term)
        first, second = (video_hits, song_hits) if LONG_WANTED.search(term) else (song_hits, video_hits)
        seen, merged = set(), []
        for t in first + second:
            if t.id not in seen and not t.live:
                seen.add(t.id)
                merged.append(t)
        return merged[:limit]

    def known(self, video_id: str) -> Track | None:
        """A video seen before, without asking YouTube."""
        with self._lock:
            return self._known.get(video_id)

    def track(self, video_id: str) -> Track:
        watch_id(video_id)
        with self._lock:
            known = self._known.get(video_id)
        if known:
            return known
        found = self.search(video_id)
        if not found:
            raise MediaError(f"Video nicht gefunden: {video_id}")
        return found[0]

    def related(self, video_id: str) -> list[Track]:
        found = music_only(self.catalog.related(watch_id(video_id)))   # no mixes, podcasts ...
        self.remember(found)
        return found

    def artist(self, name: str) -> list[Track]:
        """An artist's songs, their own uploads first."""
        name = " ".join(str(name).split())[:80]
        if not name:
            raise ValueError("Künstler fehlt.")
        found = artist_songs(self.catalog.lookup(name, 30), name)
        self.remember(found)
        return found

    def newest(self, artist: str, limit: int = 4) -> list[Track]:
        """The artist's latest songs (their own uploads only)."""
        found = [t for t in self.catalog.latest(artist, 15) if looks_like_song(t) and by_artist(t, artist)]
        self.remember(found)
        return found[:limit]

    def suggest(self, query: str) -> list[str]:
        return self.catalog.suggest(query[:200])
