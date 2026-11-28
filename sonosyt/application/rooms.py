"""Rooms: discovery, transport controls, volume, grouping, tone and Sonos favourites."""

from __future__ import annotations

from ..domain.chapters import next_start, previous_start
from .chapters import ChapterService
from .playback import PlaybackService
from .ports import SpeakerSystem


class RoomService:
    def __init__(self, speakers: SpeakerSystem, playback: PlaybackService, chapters: ChapterService | None = None):
        self.speakers = speakers
        self.playback = playback
        self.chapters = chapters

    def list(self, refresh: bool = False) -> list[dict]:
        return self.speakers.speakers(refresh)

    def overview(self) -> list[dict]:
        """Every playing group with what it plays and its volume, for the rooms tab."""
        return self.speakers.overview()

    def pause_all(self) -> dict:
        paused = []
        for group in self.speakers.overview():
            if group.get("state") in ("PLAYING", "TRANSITIONING"):
                try:
                    self.speakers.control(group["name"], "pause")
                    paused.append(group["name"])
                except Exception:  # noqa: BLE001 - a room that is busy: the others still pause
                    continue
        return {"paused": paused}

    def control(self, speaker: str, action: str | None = None, value=None, to=None,
                volume=None, single: bool = False, chapters: bool = True) -> dict:
        if volume is not None:
            self.speakers.set_volume(speaker, int(volume), bool(single))
        if action in ("next", "previous") and chapters:
            jumped = self._chapter_jump(speaker, action)
            if jumped:
                return jumped
        if action:
            self.speakers.control(speaker, str(action), None if value is None else int(value),
                                  None if to is None else int(to))
        return {"ok": True}

    def _chapter_jump(self, speaker: str, action: str) -> dict | None:
        """In a long video with chapters, "next"/"previous" move between chapters
        (also from the lock screen); past the last one "next" goes to the next track."""
        if self.chapters is None:
            return None
        status = self.speakers.status(speaker)
        known = self.chapters.known(status.get("video_id") or "") if status.get("video_id") else None
        if not known or status.get("live"):
            return None
        position = status.get("position") or 0
        target = next_start(known, position) if action == "next" else previous_start(known, position)
        if target is None:
            return None
        self.speakers.control(speaker, "seek", target, None)
        title = next(c["title"] for c in known if c["start"] == target)
        return {"ok": True, "chapter": title, "start": target}

    def queue(self, speaker: str) -> list[dict]:
        return self.speakers.queue(speaker)

    def rooms(self, speaker: str) -> list[dict]:
        return self.speakers.rooms(speaker)

    def group(self, speaker: str, room: str, join: bool) -> list[dict]:
        self.speakers.group(speaker, room, join)
        return self.speakers.rooms(speaker)

    def set_eq(self, room: str, bass=None, treble=None, loudness=None) -> dict:
        return self.speakers.set_eq(room, bass, treble, loudness)

    def require(self, speaker: str) -> None:
        """Raises SpeakerError unless the room exists."""
        self.speakers.address(speaker)
