"""Audio for the speakers, covers, and the facts and checks of the settings screen."""

from __future__ import annotations

import threading
import time

from ..domain.errors import MediaError
from ..domain.track import watch_id
from .playback import PlaybackService
from .ports import AudioConverter, Network, SpeakerSystem, Thumbnails, Tools, VideoFeed


def version_key(version: str) -> tuple:
    """"0.2.25" -> (0, 2, 25); anything else (a local build) counts as oldest."""
    parts = str(version).split(".")
    return tuple(int(p) for p in parts) if all(p.isdigit() for p in parts) else ()


class StreamingService:
    """What the speakers fetch. Also notes who fetched, for the connection check."""

    def __init__(self, converter: AudioConverter, thumbnails: Thumbnails, video: VideoFeed | None = None):
        self.converter = converter
        self.thumbnails = thumbnails
        self.video_feed = video
        self._fetches: dict[str, float] = {}  # client address -> last audio request
        self._lock = threading.Lock()

    def note_fetch(self, client: str) -> None:
        with self._lock:
            self._fetches[client] = time.time()

    def last_fetch(self, client: str) -> float | None:
        """When ``client`` last fetched audio; else when anyone did (a stereo pair or
        group may fetch through another member)."""
        with self._lock:
            return self._fetches.get(client) or max(self._fetches.values(), default=None)

    def cached(self, video_id: str):
        return self.converter.cached(watch_id(video_id))

    def job(self, video_id: str):
        return self.converter.ensure(watch_id(video_id))

    def live(self, video_id: str):
        return self.converter.live(watch_id(video_id))

    def video(self, video_id: str, start: int = 0, end: int | None = None):
        """A piece of the silent video the phone shows while Sonos plays the sound."""
        if self.video_feed is None:
            raise MediaError("Kein Videostream verfügbar.")
        return self.video_feed.open(watch_id(video_id), max(0, start), end)

    def warm_video(self, video_id: str) -> None:
        if self.video_feed is not None:
            self.video_feed.warm(watch_id(video_id))

    def cover(self, video_id: str) -> bytes:
        return self.thumbnails.get(watch_id(video_id))


# The first YouTube video ("Me at the zoo", 19 s): short, and it stays online.
TEST_VIDEO = "jNQXAC9IVRw"


class SystemService:
    def __init__(self, version: str, speakers: SpeakerSystem, converter: AudioConverter, network: Network,
                 tools: Tools, playback: PlaybackService, streaming: StreamingService, tracks=None,
                 clock=time.monotonic):
        self.version = version
        self.speakers = speakers
        self.converter = converter
        self.network = network
        self.tools = tools
        self.playback = playback
        self.streaming = streaming
        self.tracks = tracks
        self.clock = clock
        self._ytdlp: tuple[float, str] | None = None

    def info(self) -> dict:
        now = time.monotonic()
        if not self._ytdlp or now - self._ytdlp[0] > 600:  # asking yt-dlp takes a moment
            self._ytdlp = (now, self.tools.ytdlp_version())
        return {"version": self.version, "ytdlp": self._ytdlp[1], "cache": self.converter.cache_info()}

    def check_update(self) -> dict:
        """Is a newer server published? (Installing it is Unraid's or Docker's job.)"""
        latest = self.tools.latest_server_version()
        return {"current": self.version, "latest": latest,
                "newer": bool(latest) and version_key(latest) > version_key(self.version)}

    def clear_cache(self) -> dict:
        removed = self.converter.clear_cache()
        return {"removed": removed, **self.info()}

    def self_test(self, speaker: str | None = None) -> dict:
        """The whole way with real YouTube, step by step: search, video details, bot
        protection, converting the sound, the picture - and the room, if one is given.
        Nothing is played."""
        steps = []

        def step(name: str, check, required: bool = True) -> None:
            started = self.clock()
            try:
                ok, detail = check()
            except Exception as exc:  # noqa: BLE001 - the report says what failed and why
                ok, detail = False, str(exc) or exc.__class__.__name__
            steps.append({"name": name, "ok": bool(ok), "detail": detail, "required": required,
                          "seconds": round(self.clock() - started, 1)})

        def search():
            found = self.tracks.search("me at the zoo", limit=3)
            return bool(found), f"{len(found)} Treffer"

        def details():
            track = self.tracks.track(TEST_VIDEO)
            return True, f"„{track.title}“"

        def bot_protection():
            running = self.tools.bot_protection()
            return bool(running), (f"PO-Token-Dienst {running.get('version', '')} läuft" if running
                                   else "läuft nicht – YouTube fragt dann eher nach einer Anmeldung")

        def convert():
            cached = self.converter.cached(TEST_VIDEO) is not None
            job = self.converter.ensure(TEST_VIDEO)
            if not job.done.wait(120):
                return False, "Zeitüberschreitung nach 2 Minuten"
            if not job.ok:
                return False, job.error or "Umwandlung fehlgeschlagen"
            size = job.final.stat().st_size // 1024 if job.final and job.final.exists() else 0
            return True, f"{size} KB" + (" (lag schon im Zwischenspeicher)" if cached else "")

        def picture():
            self.streaming.warm_video(TEST_VIDEO)
            return True, "Videostream gefunden"

        step("YouTube-Suche", search)
        step("Video-Infos", details)
        step("Bot-Schutz", bot_protection, required=False)
        step("Ton umwandeln", convert)
        step("Videobild", picture, required=False)
        def room():
            reachable = self.speakers.reachable(speaker)
            return reachable, "antwortet" if reachable else "antwortet nicht (Port 1400)"

        if speaker:
            step(f"Lautsprecher {speaker}", room)
        return {"ok": all(s["ok"] for s in steps if s["required"]), "steps": steps}

    def diagnose(self, speaker: str) -> dict:
        """Who can reach whom: server -> YouTube, server -> speaker, speaker -> server."""
        address = self.speakers.address(speaker)
        fetched = self.streaming.last_fetch(address)
        return {
            "youtube": self.network.youtube_reachable(),
            "speaker": self.speakers.reachable(speaker),
            "fetched_ago": None if fetched is None else int(time.time() - fetched),
            "stream_base": self.playback.base_url(address),
            "bot_protection": bool(self.tools.bot_protection()),
        }
