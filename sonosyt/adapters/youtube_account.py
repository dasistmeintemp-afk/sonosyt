"""An optional YouTube sign-in for yt-dlp, from a cookies.txt export.

Implements the YouTubeAccount port. With it, yt-dlp sees what the signed-in
account sees: its playlists, liked videos and "Watch later", age-restricted
videos - and YouTube asks far less often "Sign in to confirm you're not a bot".

The cookies are a full sign-in, so they stay on the server: written with owner
permissions only and never sent back out. Every yt-dlp run gets its own copy,
because yt-dlp writes the file back when it exits and parallel runs would
otherwise overwrite each other.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path

from ..domain.errors import MediaError, UserError
from ..domain.playback import youtube_problem

HEADER = "# Netscape HTTP Cookie File\n# sonosyt: YouTube sign-in (only youtube.com and google.com)\n"
DOMAINS = re.compile(r"(^|\.)(youtube\.com|google\.com)$", re.I)
SIGN_IN = {"SAPISID", "__Secure-3PAPISID", "__Secure-3PSID", "__Secure-1PSID", "SID", "LOGIN_INFO"}
COPY_LIFETIME = 6 * 3600

_cookies: Path | None = None


def configure(path: str | os.PathLike | None) -> None:
    """Where the sign-in lives (set once at startup)."""
    global _cookies
    _cookies = Path(path) if path else None


def cookie_args() -> list[str]:
    """yt-dlp arguments for the sign-in, or none without one."""
    if _cookies is None or not _cookies.is_file():
        return []
    copies = _cookies.parent / "cookies-tmp"
    copies.mkdir(mode=0o700, exist_ok=True)
    now = time.time()
    for old in copies.glob("*.txt"):  # left by finished runs
        try:
            if now - old.stat().st_mtime > COPY_LIFETIME:
                old.unlink()
        except OSError:
            pass
    copy = copies / f"{uuid.uuid4().hex}.txt"
    shutil.copyfile(_cookies, copy)
    os.chmod(copy, 0o600)
    return ["--cookies", str(copy)]


def parse(text: str) -> list[str]:
    """The YouTube and Google lines of a cookies.txt export."""
    keep = []
    for line in (text or "").splitlines():
        line = line.strip("\r")
        fields = line.split("\t")
        if len(fields) != 7:
            continue
        domain = fields[0].removeprefix("#HttpOnly_").lstrip(".")
        if DOMAINS.search(domain):
            keep.append(line)
    return keep


class YouTubeAccount:
    def __init__(self, path: str | os.PathLike):
        self.path = Path(path)
        configure(self.path)

    def connected(self) -> bool:
        return self.path.is_file()

    def save(self, text: str) -> int:
        lines = parse(text)
        names = {line.split("\t")[5] for line in lines if "youtube.com" in line.split("\t")[0].lower()}
        if not names & SIGN_IN:
            raise UserError("In der Datei steckt keine YouTube-Anmeldung. Bitte cookies.txt exportieren, "
                             "während du auf youtube.com angemeldet bist.")
        tmp = self.path.with_suffix(".new")
        tmp.write_text(HEADER + "\n".join(lines) + "\n", "utf-8")
        os.chmod(tmp, 0o600)
        os.replace(tmp, self.path)
        shutil.rmtree(self.path.parent / "cookies-tmp", ignore_errors=True)
        return len(lines)

    def clear(self) -> None:
        self.path.unlink(missing_ok=True)
        shutil.rmtree(self.path.parent / "cookies-tmp", ignore_errors=True)

    def playlists(self) -> list[dict]:
        """The account's own and saved playlists."""
        if not self.connected():
            return []
        cmd = [sys.executable, "-m", "yt_dlp", *cookie_args(), "--dump-single-json", "--flat-playlist",
               "--no-warnings", "--", "https://www.youtube.com/feed/playlists"]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
        except subprocess.TimeoutExpired as exc:
            raise MediaError("YouTube antwortet nicht (Zeitüberschreitung).") from exc
        if proc.returncode != 0:
            lines = (proc.stderr or "").strip().splitlines()
            raise MediaError(youtube_problem(lines[-1] if lines else "yt-dlp ist fehlgeschlagen."))
        try:
            entries = (json.loads(proc.stdout) or {}).get("entries") or []
        except ValueError as exc:
            raise MediaError("Unerwartete Antwort von yt-dlp.") from exc
        out = []
        for entry in entries:
            list_id = entry.get("id") or ""
            match = re.search(r"[?&]list=([\w-]+)", entry.get("url") or "")
            list_id = match.group(1) if match else list_id
            if re.fullmatch(r"[\w-]{2,64}", list_id) and list_id not in ("LL", "WL"):
                out.append({"id": list_id, "title": entry.get("title") or "Playlist",
                            "count": entry.get("playlist_count")})
        return out
