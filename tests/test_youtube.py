import pytest

from sonosyt.adapters import youtube
from sonosyt.adapters.youtube import lookup
from sonosyt.domain.errors import MediaError
from sonosyt.domain.track import Track


@pytest.fixture
def extract(monkeypatch):
    calls = []
    result = {}

    def fake(target, playlist=False, **kwargs):
        calls.append(target)
        return result

    monkeypatch.setattr(youtube, "_extract", fake)
    return calls, result


def test_search_term_becomes_ytsearch(extract):
    calls, result = extract
    result["entries"] = [
        {"id": "aaaaaaaaaaa", "title": "One", "channel": "Chan", "duration": 61.0},
        {"id": "UCnotAVideoId_channel", "title": "A channel"},
        None,
    ]
    tracks = lookup("some song", limit=5)
    assert calls == ["ytsearch5:some song"]
    assert tracks == [Track("aaaaaaaaaaa", "One", "Chan", 61)]
    assert tracks[0].thumbnail == "https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg"


def test_single_video_url_and_bare_id(extract):
    calls, result = extract
    result.update({"id": "bbbbbbbbbbb", "title": "Solo", "uploader": "Up"})
    assert lookup("https://youtu.be/bbbbbbbbbbb") == [Track("bbbbbbbbbbb", "Solo", "Up", None)]
    lookup("bbbbbbbbbbb")
    assert calls == [
        "https://youtu.be/bbbbbbbbbbb",
        "https://www.youtube.com/watch?v=bbbbbbbbbbb",
    ]


def test_rejects_non_youtube_urls(extract):
    calls, _ = extract
    for url in ("https://example.com/video", "http://youtube.com.evil.test/watch?v=x"):
        with pytest.raises(MediaError):
            lookup(url)
    assert calls == []


def test_empty_query(extract):
    assert lookup("   ") == []


def test_live_videos_are_flagged(extract):
    _, result = extract
    result["entries"] = [
        {"id": "aaaaaaaaaaa", "title": "Radio", "live_status": "is_live", "duration": 0},
        {"id": "bbbbbbbbbbb", "title": "Was live", "live_status": "was_live", "duration": 30},
    ]
    live, done = lookup("lofi")
    assert live.live and live.duration is None
    assert not done.live and done.duration == 30
    assert Track.from_dict(live.to_dict()) == live


def test_related_uses_the_mix_and_drops_the_video_itself(extract):
    calls, result = extract
    result["entries"] = [{"id": "aaaaaaaaaaa", "title": "Self"}, {"id": "bbbbbbbbbbb", "title": "Next"}]
    assert [t.id for t in youtube.related("aaaaaaaaaaa")] == ["bbbbbbbbbbb"]
    assert calls == ["https://www.youtube.com/watch?v=aaaaaaaaaaa&list=RDaaaaaaaaaaa"]


def test_extract_reads_json_from_the_ytdlp_subprocess(monkeypatch):
    import subprocess

    seen = {}

    def run(cmd, **kwargs):
        seen["cmd"] = cmd
        return subprocess.CompletedProcess(cmd, 0, '{"id": "aaaaaaaaaaa", "title": "T"}', "")

    monkeypatch.setattr(youtube.subprocess, "run", run)
    assert lookup("aaaaaaaaaaa") == [Track("aaaaaaaaaaa", "T")]
    assert seen["cmd"][-2:] == ["--", "https://www.youtube.com/watch?v=aaaaaaaaaaa"]
    assert "--no-playlist" in seen["cmd"] and "yt_dlp" in seen["cmd"]

    def fail(cmd, **kwargs):
        return subprocess.CompletedProcess(cmd, 1, "", "WARNING: x\nERROR: Video unavailable\n")

    monkeypatch.setattr(youtube.subprocess, "run", fail)
    with pytest.raises(MediaError, match="Video unavailable"):
        lookup("aaaaaaaaaaa")


def test_catalog_updates_ytdlp_once_when_youtube_changed(monkeypatch):
    from sonosyt.adapters.youtube import YtDlpCatalog

    attempts = []

    def flaky(query, limit=10, auth=()):
        attempts.append(query)
        if len(attempts) == 1:
            raise MediaError("ERROR: [youtube] abc: Unable to extract player response; please report this issue")
        return [Track("aaaaaaaaaaa", "T")]

    monkeypatch.setattr(youtube, "lookup", flaky)
    heals, now = [], [1000.0]
    catalog = YtDlpCatalog(heal=lambda: heals.append(1) or True, clock=lambda: now[0])
    assert catalog.lookup("song") == [Track("aaaaaaaaaaa", "T")]
    assert heals == [1] and attempts == ["song", "song"]

    def broken(query, limit=10, auth=()):
        raise MediaError("Unable to extract")

    monkeypatch.setattr(youtube, "lookup", broken)
    with pytest.raises(MediaError):
        catalog.lookup("again")  # within the hour: no second update
    assert heals == [1]
    now[0] += 3601
    with pytest.raises(MediaError):
        catalog.lookup("later")  # updated again, still broken: the error comes through
    assert heals == [1, 1]


def test_real_errors_do_not_trigger_an_update(monkeypatch):
    from sonosyt.adapters.youtube import YtDlpCatalog

    def unavailable(query, limit=10, auth=()):
        raise MediaError("ERROR: [youtube] abc: Video unavailable")

    monkeypatch.setattr(youtube, "lookup", unavailable)
    heals = []
    with pytest.raises(MediaError, match="Video unavailable"):
        YtDlpCatalog(heal=lambda: heals.append(1) or True).lookup("x")
    with pytest.raises(MediaError):
        YtDlpCatalog().lookup("x")  # without auto-update nothing is attempted
    assert heals == []


def test_sign_in_arguments_reach_yt_dlp(monkeypatch):
    seen = []

    class Proc:
        returncode = 0
        stdout = '{"entries": []}'
        stderr = ""

    monkeypatch.setattr(youtube.subprocess, "run", lambda cmd, **kw: seen.append(cmd) or Proc())
    catalog = youtube.YtDlpCatalog(auth=lambda: ["--cookies", "/data/copy.txt"])
    catalog.lookup("song")
    catalog.related("aaaaaaaaaaa")
    assert all(cmd[3:5] == ["--cookies", "/data/copy.txt"] for cmd in seen) and len(seen) == 2
    youtube.YtDlpCatalog().lookup("song")
    assert "--cookies" not in seen[-1]   # no sign-in: no cookies
