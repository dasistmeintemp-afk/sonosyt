"""The real sonosyt server with simulated speakers, YouTube and video, for browser tests.

    python tests/e2e/simulator.py PORT CACHE_DIR [VIDEO_FILE]

Everything the web UI talks to is real (HTTP server, application, library);
only the outside world is replaced: Sonos speakers that keep a queue and a
clock, a YouTube that answers from a fixed catalogue, a video feed that serves
a local file. GET /_log shows what the speakers were told to do.
"""

from __future__ import annotations

import sys
import threading
import time
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from sonosyt.adapters.http import server as http_server  # noqa: E402
from sonosyt.application.ports import VideoPiece  # noqa: E402
from sonosyt.bootstrap import build  # noqa: E402
from sonosyt.domain.errors import MediaError, SpeakerError  # noqa: E402
from sonosyt.domain.track import Track  # noqa: E402

SET = Track("aaaaaaaaaaa", "Fred again.. - Rooftop Live (Official Video)", "Fred again..", 6128)
SONG = Track("bbbbbbbbbbb", "Delilah", "Fred again.. - Topic", 233, song=True)
VIDEO = Track("ccccccccccc", "Ein ziemlich langer Videotitel, der umbrechen muss", "Kanal Zwei", 215)
LIVE = Track("ddddddddddd", "lofi radio", "Lofi Girl", None, live=True)
CATALOG = [SET, SONG, VIDEO, LIVE]
CHAPTERS = ["Intro", "Marea", "Rumble", "Delilah", "Jungle", "Adore U", "Kyle", "Outro"]


class Speakers:
    """Rooms with a queue, a play state and a clock; grouping and volume per room."""

    ROOMS = ("Wohnzimmer", "Küche", "Bad")

    def __init__(self):
        self.lock = threading.Lock()
        self.queue_items: list[Track] = []
        self.index = -1
        self.state = "STOPPED"
        self.started = time.time()   # when position 0 was (while playing)
        self.paused_at = 0.0
        self.volumes = {"Wohnzimmer": 20, "Küche": 15, "Bad": 8}
        self.grouped = {"Wohnzimmer"}
        self.log: list[list] = []

    # -- helpers
    def _check(self, room):
        if room not in self.ROOMS:
            raise SpeakerError(f"Raum nicht gefunden: {room}")

    def _position(self) -> int:
        return int(time.time() - self.started) if self.state == "PLAYING" else int(self.paused_at)

    # -- SpeakerSystem
    def speakers(self, refresh=False):
        return [{"name": r, "ip": f"10.0.0.{i + 10}", "group": sorted(self.grouped) if r in self.grouped else [r]}
                for i, r in enumerate(self.ROOMS)]

    def address(self, room):
        self._check(room)
        return "127.0.0.1"

    def reachable(self, room):
        return True

    def enqueue(self, room, items, mode):
        self._check(room)
        with self.lock:
            tracks = [t for t, _ in items]
            self.log.append(["enqueue", mode, [t.id for t in tracks]])
            if mode == "now":
                at = self.index + 1
                self.queue_items[at:at] = tracks
                self.index, self.state, self.started = at, "PLAYING", time.time()
            elif mode == "next":
                self.queue_items[self.index + 1:self.index + 1] = tracks
            else:
                self.queue_items.extend(tracks)
            return self.index + 1

    def control(self, room, action, value=None, to=None):
        self._check(room)
        with self.lock:
            self.log.append(["control", action, value])
            if action == "play":
                self.state, self.started = "PLAYING", time.time() - self.paused_at
            elif action == "pause":
                self.paused_at, self.state = self._position(), "PAUSED_PLAYBACK"
            elif action == "seek":
                self.started, self.paused_at = time.time() - int(value), int(value)
            elif action in ("next", "previous") and self.queue_items:
                step = 1 if action == "next" else -1
                self.index = max(0, min(len(self.queue_items) - 1, self.index + step))
                self.started = time.time()
            elif action == "play_index":
                self.index, self.state, self.started = int(value), "PLAYING", time.time()

    def set_volume(self, room, volume, single=False):
        self._check(room)
        self.volumes[room] = int(volume)
        self.log.append(["volume", room, int(volume)])

    def status(self, room):
        self._check(room)
        with self.lock:
            t = self.queue_items[self.index] if 0 <= self.index < len(self.queue_items) else None
            return {"speaker": room, "state": self.state if t else "STOPPED",
                    "title": t.title if t else "", "artist": t.uploader if t else "",
                    "position": self._position() if t else 0, "duration": (t.duration or 0) if t else 0,
                    "album_art": "", "queue_position": self.index + 1 if t else 0,
                    "queue_length": len(self.queue_items), "video_id": t.id if t else None,
                    "live": bool(t and t.live), "shuffle": False, "repeat": 0, "sleep": 0,
                    "volume": self.volumes[room], "muted": False, "crossfade": False}

    def queue(self, room):
        self._check(room)
        return [{"title": t.title, "artist": t.uploader, "album_art": "", "video_id": t.id, "live": t.live}
                for t in self.queue_items]

    def rooms(self, room):
        return [{"name": r, "volume": self.volumes[r], "grouped": r in self.grouped, "selected": r == room}
                for r in self.ROOMS]

    def group(self, room, other, join):
        (self.grouped.add if join else self.grouped.discard)(other)
        self.log.append(["group", other, join])

    def set_eq(self, room, bass=None, treble=None, loudness=None):
        return {"bass": bass or 0, "treble": treble or 0, "loudness": bool(loudness)}

    def overview(self):
        s = self.status("Wohnzimmer")
        return [{"name": r, "members": sorted(self.grouped) if r == "Wohnzimmer" else [r],
                 "state": s["state"] if r == "Wohnzimmer" else "STOPPED",
                 "title": s["title"] if r == "Wohnzimmer" else "", "artist": s["artist"] if r == "Wohnzimmer" else "",
                 "album_art": "", "video_id": s["video_id"] if r == "Wohnzimmer" else None,
                 "volume": self.volumes[r], "muted": False}
                for r in self.ROOMS if r == "Wohnzimmer" or r not in self.grouped]


def youtube():
    def lookup(query, limit=10):
        if query == "nichts":
            return []
        by_id = [t for t in CATALOG if t.id == query]   # the server looks a bare id up
        if by_id:
            return by_id
        if query.startswith("https://www.youtube.com/playlist"):
            return [SONG, VIDEO]
        if query == "Fred again..":   # an artist page
            return [SONG, SET, VIDEO]
        return [t for t in CATALOG if not t.song][:limit]

    def no_cover(video_id):
        raise MediaError("kein Cover")

    return SimpleNamespace(
        lookup=lookup,
        music_search=lambda q, limit=10: [SONG],
        related=lambda video_id: [VIDEO, SONG],
        latest=lambda q, limit=10: [Track("eeeeeeeeeee", f"{q} - Neue Single", q, 190)],
        suggest=lambda q: [q + " live", q + " remix"],
        chapters=lambda vid: ([{"start_time": i * 600, "title": t} for i, t in enumerate(CHAPTERS)]
                              if vid == SET.id else []),
        thumbnail=no_cover,
    )


class VideoFeed:
    def __init__(self, path: str | None):
        self.data = Path(path).read_bytes() if path else b""

    def warm(self, video_id):
        pass

    def open(self, video_id, start, end):
        if not self.data:
            raise MediaError("kein Video")
        if start >= len(self.data):
            raise ValueError("außerhalb")
        last = min(len(self.data) - 1, end if end is not None else start + 4 * 1024 * 1024 - 1)
        return VideoPiece(start, last, len(self.data), "video/webm", iter([self.data[start:last + 1]]))


class Converter:
    """Pretends every track converts at once (no YouTube here)."""

    max_cache_bytes = 1 << 30

    def ensure(self, video_id):
        event = threading.Event()
        event.set()
        return SimpleNamespace(error=None, ok=True, done=event, final=None,
                               wait_for_data=lambda timeout: True, follow=lambda: iter(()))

    def prefetch(self, ids):
        pass

    def pin(self, ids):
        self.pinned = list(ids)

    def cached(self, video_id):
        return None

    def live(self, video_id):
        return iter(())

    def cache_info(self):
        return {"files": 0, "bytes": 0, "max_bytes": self.max_cache_bytes, "pinned": len(getattr(self, "pinned", []))}

    def clear_cache(self):
        return 0


def main() -> None:
    port, cache = int(sys.argv[1]), sys.argv[2]
    video = sys.argv[3] if len(sys.argv) > 3 else None
    speakers = Speakers()
    app = build(
        cache, port=port, speakers=speakers, catalog=youtube(), converter=Converter(),
        network=SimpleNamespace(local_address_for=lambda peer: "127.0.0.1", youtube_reachable=lambda: True),
        tools=SimpleNamespace(ytdlp_version=lambda: "2026.12.01", latest_server_version=lambda: "0.2.99",
                              bot_protection=lambda: {"version": "2.0.2"}),
        lyrics_source=SimpleNamespace(search=lambda params: [{
            "trackName": "Delilah", "artistName": "Fred again..", "duration": 233, "plainLyrics": "la",
            "syncedLyrics": "\n".join(f"[00:{i * 3:02d}.00] Zeile {i + 1}" for i in range(20))}]),
        video_feed=VideoFeed(video),
        chart_source=SimpleNamespace(top_songs=lambda country, n: [
            {"title": "Delilah", "artist": "Fred again..", "art": ""},
            {"title": "Komet", "artist": "Apache 207", "art": ""}]),
    )
    original = http_server.Handler.do_GET

    def do_get(handler):
        if handler.path == "/_log":
            return handler._json(speakers.log)
        return original(handler)

    http_server.Handler.do_GET = do_get
    print(f"simulator on http://127.0.0.1:{port}/", flush=True)
    http_server.make_server(app, "127.0.0.1", port).serve_forever()


if __name__ == "__main__":
    main()
