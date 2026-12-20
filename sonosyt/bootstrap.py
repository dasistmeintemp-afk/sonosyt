"""Composition root: builds the application from its adapters.

The only place that knows which technology implements which port. Tests pass
fakes for any of them.
"""

from __future__ import annotations

import os
import shutil
from pathlib import Path

from . import __version__
from .application.alarms import AlarmService
from .application.app import Application
from .application.account import AccountService
from .application.artists import ArtistService
from .application.background import AutoplayService, Monitor
from .application.chapters import ChapterService
from .application.charts import ChartService
from .application.library import LibraryService
from .application.lyrics import LyricsService
from .application.playback import PlaybackService
from .application.presets import PresetService
from .application.rooms import RoomService
from .application.sleep_fade import SleepFader
from .application.sources import SourcePlayer
from .application.system import StreamingService, SystemService
from .application.tracks import TrackCatalog


def build(
    cache_dir: str | os.PathLike,
    *,
    port: int = 8327,
    public_url: str | None = None,
    speaker_ips: list[str] | None = None,
    bitrate: str = "192k",
    cache_size_mb: int = 2048,
    prefetch_wait: float = 8.0,
    auto_update: bool = False,
    speakers=None,
    catalog=None,
    converter=None,
    library=None,
    lyrics_source=None,
    network=None,
    tools=None,
    thumbnails=None,
    video_feed=None,
    chart_source=None,
    charts_country: str = "de",
    normalize: bool = True,
    youtube_account=None,
) -> Application:
    cache_dir = Path(cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)
    if youtube_account is None:
        youtube_account = _youtube_account(cache_dir)
    auth = youtube_account.cookie_args   # every yt-dlp run asks for the sign-in anew
    speakers = speakers or _speakers(speaker_ips)
    catalog = catalog or _catalog(auto_update, auth)
    converter = converter or _converter(cache_dir, bitrate, cache_size_mb, normalize, auth)
    library = library or _library(cache_dir)
    lyrics_source = lyrics_source or _lyrics_source()
    network = network or _network()
    tools = tools or _tools()
    thumbnails = thumbnails or _thumbnails(cache_dir, catalog)
    video_feed = video_feed or _video_feed(auth)
    chart_source = chart_source or _chart_source()

    tracks = TrackCatalog(catalog, converter, library)
    playback = PlaybackService(speakers, converter, tracks, library, network,
                               port=port, public_url=public_url, prefetch_wait=prefetch_wait)
    chapters = ChapterService(catalog)
    rooms = RoomService(speakers, playback, chapters)
    sources = SourcePlayer(library, speakers, playback)
    alarms = AlarmService(library, speakers, playback, rooms, sources)
    autoplay = AutoplayService(speakers, tracks, library, playback)
    streaming = StreamingService(converter, thumbnails, video_feed)
    return Application(
        tracks=tracks,
        playback=playback,
        rooms=rooms,
        library=LibraryService(library, tracks, rooms, converter),
        alarms=alarms,
        presets=PresetService(library, speakers, rooms, sources),
        lyrics=LyricsService(lyrics_source),
        autoplay=autoplay,
        monitor=Monitor(speakers, converter, library, playback, autoplay, alarms, chapters=chapters,
                        sleep_fader=SleepFader(speakers)),
        streaming=streaming,
        system=SystemService(__version__, speakers, converter, network, tools, playback, streaming, tracks),
        charts=ChartService(chart_source, tracks, charts_country),
        artists=ArtistService(tracks, library),
        account=AccountService(youtube_account),
        chapters=chapters,
    )



# -- the default adapter for each port -----------------------------------------------------------
# Imported only when used, so tests that pass fakes need none of the libraries behind them.


def _youtube_account(cache_dir: Path):
    from .adapters.youtube_account import YouTubeAccount

    return YouTubeAccount(cache_dir / "youtube-cookies.txt")


def _speakers(speaker_ips):
    from .adapters.sonos import SonosController

    return SonosController(ips=speaker_ips)


def _catalog(auto_update: bool, auth):
    from .adapters.youtube import YtDlpCatalog

    heal = None
    if auto_update:  # yt-dlp may update itself: do so at once when YouTube changed
        from .adapters.updater import update_ytdlp

        heal = update_ytdlp
    return YtDlpCatalog(heal=heal, auth=auth)


def _converter(cache_dir: Path, bitrate: str, cache_size_mb: int, normalize: bool, auth):
    from .adapters.transcoder import Transcoder, ytdlp_live_url_cmd, ytdlp_source_cmd

    return Transcoder(cache_dir, bitrate=bitrate, max_cache_bytes=cache_size_mb * 1024**2, normalize=normalize,
                      source_cmd=lambda video_id: ytdlp_source_cmd(video_id, auth()),
                      live_url_cmd=lambda video_id: ytdlp_live_url_cmd(video_id, auth()))


def _library(cache_dir: Path):
    from .adapters.json_library import Library

    return Library(cache_dir / "library.json")


def _lyrics_source():
    from .adapters.lrclib import LrclibSource

    return LrclibSource()


def _network():
    from .adapters.network import SystemNetwork

    return SystemNetwork()


def _tools():
    from .adapters.pot_provider import ping
    from .adapters.updater import YtDlpTools

    return YtDlpTools(bot_check=ping)


def _thumbnails(cache_dir: Path, catalog):
    from .adapters.thumbnails import DiskThumbnailCache

    return DiskThumbnailCache(cache_dir / "thumbs", lambda video_id: catalog.thumbnail(video_id))


def _video_feed(auth):
    from .adapters.videofeed import YouTubeVideoFeed, resolve

    return YouTubeVideoFeed(resolve=lambda video_id: resolve(video_id, auth()))


def _chart_source():
    from .adapters.apple_charts import AppleCharts

    return AppleCharts()

def check_ffmpeg(ffmpeg: str = "ffmpeg") -> None:
    if not shutil.which(ffmpeg):
        raise SystemExit(
            "ffmpeg wurde nicht gefunden. Bitte installieren "
            "(z. B. `sudo apt install ffmpeg` oder `brew install ffmpeg`)."
        )
