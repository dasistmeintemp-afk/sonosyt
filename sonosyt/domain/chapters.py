"""Chapters of long videos (DJ sets, concerts, albums): where they start, which one
plays, and where "next" and "previous" lead."""

from __future__ import annotations

LONG_VIDEO = 20 * 60   # shorter videos are songs: their chapters are not worth a lookup
RESTART = 4            # "previous" within this many seconds of a chapter start goes one further back


def normalize(raw, duration: int | None = None) -> list[dict]:
    """yt-dlp's chapter list as [{"start", "title"}], sorted, without duplicates or junk."""
    out = []
    for item in raw or []:
        try:
            start = int(float(item.get("start_time") if "start_time" in item else item.get("start")))
        except (TypeError, ValueError, AttributeError):
            continue
        if start < 0 or (duration and start >= duration) or any(c["start"] == start for c in out):
            continue
        out.append({"start": start, "title": str(item.get("title") or "").strip()[:120] or f"Kapitel {len(out) + 1}"})
    out.sort(key=lambda c: c["start"])
    return out if len(out) >= 2 else []


def index_at(chapters: list[dict], position: float) -> int:
    """The chapter playing at ``position`` (-1 before the first)."""
    current = -1
    for i, chapter in enumerate(chapters):
        if chapter["start"] <= position:
            current = i
    return current


def next_start(chapters: list[dict], position: float) -> int | None:
    """Where the next chapter starts; None in the last one."""
    i = index_at(chapters, position)
    return chapters[i + 1]["start"] if i + 1 < len(chapters) else None


def previous_start(chapters: list[dict], position: float) -> int | None:
    """The start of this chapter, or of the one before when it has only just begun.
    None before the first chapter's restart window (then the previous track is meant)."""
    i = index_at(chapters, position)
    if i < 0:
        return None
    if position - chapters[i]["start"] > RESTART:
        return chapters[i]["start"]
    return chapters[i - 1]["start"] if i > 0 else None
