from sonosyt.application.chapters import ChapterService
from sonosyt.application.rooms import RoomService
from sonosyt.domain.chapters import index_at, next_start, normalize, previous_start

RAW = [{"start_time": 0.0, "title": "Intro"}, {"start_time": 300.5, "title": "Track 2"},
       {"start_time": 300.9, "title": "dup"}, {"start_time": 900, "title": ""}, {"start_time": 99999, "title": "x"}]


def test_normalize_and_moves():
    chapters = normalize(RAW, duration=3600)
    assert chapters == [{"start": 0, "title": "Intro"}, {"start": 300, "title": "Track 2"},
                        {"start": 900, "title": "Kapitel 3"}]
    assert normalize([{"start_time": 0, "title": "only one"}]) == []
    assert index_at(chapters, 450) == 1
    assert next_start(chapters, 450) == 900 and next_start(chapters, 1000) is None
    assert previous_start(chapters, 450) == 300      # back to this chapter's start
    assert previous_start(chapters, 302) == 0        # just began: the one before
    assert previous_start(chapters, 2) is None       # first chapter just began: previous track


class Catalog:
    def __init__(self):
        self.asked = 0

    def chapters(self, vid):
        self.asked += 1
        return RAW


class Speakers:
    def __init__(self, position):
        self.position, self.calls = position, []

    def status(self, speaker):
        return {"video_id": "aaaaaaaaaaa", "position": self.position, "duration": 3600, "live": False}

    def control(self, speaker, action, value=None, to=None):
        self.calls.append((action, value))


def test_next_and_previous_follow_chapters_once_known():
    service = ChapterService(Catalog())
    speakers = Speakers(450)
    rooms = RoomService(speakers, playback=None, chapters=service)
    assert rooms.control("Bad", "next") == {"ok": True}           # not looked up yet: next track
    assert speakers.calls == [("next", None)]
    service.get("aaaaaaaaaaa", 3600)
    assert rooms.control("Bad", "next") == {"ok": True, "chapter": "Kapitel 3", "start": 900}
    assert speakers.calls[-1] == ("seek", 900)
    assert rooms.control("Bad", "previous")["start"] == 300
    speakers.position = 1000
    rooms.control("Bad", "next")
    assert speakers.calls[-1] == ("next", None)                   # after the last chapter: next track
    rooms.control("Bad", "next", chapters=False)
    assert speakers.calls[-1] == ("next", None)
    assert service.get("aaaaaaaaaaa") and service.catalog.asked == 1   # remembered
