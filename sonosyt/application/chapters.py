"""Chapters of long videos, looked up once and remembered."""

from __future__ import annotations

import logging
import threading
from collections import OrderedDict

from ..domain.chapters import normalize
from ..domain.errors import MediaError
from ..domain.track import watch_id
from .ports import VideoCatalog

log = logging.getLogger(__name__)
KEEP = 200


class ChapterService:
    def __init__(self, catalog: VideoCatalog):
        self.catalog = catalog
        self._known: OrderedDict[str, list[dict]] = OrderedDict()
        self._busy: set[str] = set()
        self._lock = threading.Lock()

    def known(self, video_id: str) -> list[dict] | None:
        """Chapters if already looked up (never waits for YouTube)."""
        with self._lock:
            return self._known.get(video_id)

    def get(self, video_id: str, duration: int | None = None) -> list[dict]:
        video_id = watch_id(video_id)
        cached = self.known(video_id)
        if cached is not None:
            return cached
        chapters = normalize(self.catalog.chapters(video_id), duration)
        with self._lock:
            self._known[video_id] = chapters
            while len(self._known) > KEEP:
                self._known.popitem(last=False)
        return chapters

    def prefetch(self, video_id: str, duration: int | None = None) -> None:
        """Look them up in the background, so "next" can use them right away."""
        with self._lock:
            if video_id in self._known or video_id in self._busy:
                return
            self._busy.add(video_id)

        def run():
            try:
                self.get(video_id, duration)
            except (MediaError, ValueError) as exc:
                log.info("chapters of %s: %s", video_id, exc)
            finally:
                with self._lock:
                    self._busy.discard(video_id)

        threading.Thread(target=run, name="chapters", daemon=True).start()
