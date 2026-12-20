"""The sleep timer fades out instead of stopping abruptly."""

from __future__ import annotations

import logging
import threading
import time

from .ports import SpeakerSystem

log = logging.getLogger(__name__)
FADE = 60    # seconds before the timer ends
STEP = 3     # seconds between volume steps


def faded_volume(original: int, remaining: float, start: float) -> int:
    """Volume `remaining` seconds before the end of a fade that began `start` seconds before it."""
    if start <= 0:
        return 0
    return max(0, round(original * max(0.0, remaining) / start))


class SleepFader:
    """Watches the sleep timer of the rooms in use (called by the Monitor)."""

    def __init__(self, speakers: SpeakerSystem, sleep=time.sleep, clock=time.monotonic):
        self.speakers = speakers
        self.sleep = sleep
        self.clock = clock
        self._fading: dict[str, int] = {}   # room -> volume before the fade
        self._lock = threading.Lock()

    def check(self, speaker: str, status: dict) -> None:
        left = int(status.get("sleep") or 0)
        playing = status.get("state") in ("PLAYING", "TRANSITIONING")
        with self._lock:
            original = self._fading.get(speaker)
        if original is not None:
            if not playing or not left:   # the timer stopped the music, or was switched off
                with self._lock:
                    self._fading.pop(speaker, None)
                self.speakers.set_volume(speaker, original)   # ready for the next time
                log.info("sleep timer in %s: volume back to %s", speaker, original)
            return
        if playing and 0 < left <= FADE and status.get("volume"):
            with self._lock:
                self._fading[speaker] = int(status["volume"])
            threading.Thread(target=self.fade, args=(speaker, int(status["volume"]), left),
                             name="sleep-fade", daemon=True).start()

    def fade(self, speaker: str, original: int, left: float) -> None:
        started = self.clock()
        while True:
            with self._lock:
                if speaker not in self._fading:
                    return   # finished or cancelled meanwhile
            remaining = left - (self.clock() - started)
            try:
                self.speakers.set_volume(speaker, faded_volume(original, remaining, left))
            except Exception as exc:  # noqa: BLE001 - try again with the next step
                log.info("sleep fade in %s: %s", speaker, exc)
            if remaining <= 0:
                return
            self.sleep(STEP)
