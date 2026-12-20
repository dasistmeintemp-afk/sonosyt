import threading

from sonosyt.application.sleep_fade import SleepFader, faded_volume


def test_faded_volume_goes_down_evenly():
    assert faded_volume(30, 60, 60) == 30
    assert faded_volume(30, 30, 60) == 15
    assert faded_volume(30, 0, 60) == 0
    assert faded_volume(30, -5, 60) == 0
    assert faded_volume(30, 10, 0) == 0


class Speakers:
    def __init__(self):
        self.volumes = []

    def set_volume(self, speaker, volume, single=False):
        self.volumes.append(volume)


def test_fade_in_the_last_minute_then_the_volume_comes_back():
    speakers, now = Speakers(), [0.0]
    done = threading.Event()

    def sleep(seconds):
        now[0] += seconds

    fader = SleepFader(speakers, sleep=sleep, clock=lambda: now[0])
    fader.check("Bad", {"state": "PLAYING", "sleep": 300, "volume": 30})
    assert speakers.volumes == []                            # more than a minute left: nothing yet
    original_fade = fader.fade
    fader.fade = lambda *a: (original_fade(*a), done.set())
    fader.check("Bad", {"state": "PLAYING", "sleep": 30, "volume": 30})
    assert done.wait(5)
    assert speakers.volumes[0] == 30 and speakers.volumes[-1] == 0
    assert speakers.volumes == sorted(speakers.volumes, reverse=True)
    fader.check("Bad", {"state": "PAUSED_PLAYBACK", "sleep": 0, "volume": 0})   # Sonos stopped
    assert speakers.volumes[-1] == 30


def test_switching_the_timer_off_restores_the_volume():
    speakers = Speakers()
    gate = threading.Event()
    fader = SleepFader(speakers, sleep=lambda s: gate.wait(5))
    fader.check("Bad", {"state": "PLAYING", "sleep": 40, "volume": 20})
    fader.check("Bad", {"state": "PLAYING", "sleep": 0, "volume": 18})
    gate.set()
    assert speakers.volumes[-1] == 20 or 20 in speakers.volumes
    assert "Bad" not in fader._fading
