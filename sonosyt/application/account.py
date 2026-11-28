"""The optional YouTube sign-in and what it opens up: the account's own lists."""

from __future__ import annotations

from .ports import YouTubeAccount

# Lists every signed-in account has
SPECIAL = [{"id": "LL", "title": "Mag ich", "special": True},
           {"id": "WL", "title": "Später ansehen", "special": True}]


class AccountService:
    def __init__(self, account: YouTubeAccount):
        self.account = account

    def status(self) -> dict:
        return {"connected": self.account.connected()}

    def connect(self, text: str) -> dict:
        lines = self.account.save(str(text or "")[:1_000_000])
        return {"connected": True, "cookies": lines}

    def disconnect(self) -> dict:
        self.account.clear()
        return {"connected": False}

    def lists(self) -> list[dict]:
        """"Mag ich", "Später ansehen" and the account's playlists, each with its YouTube link."""
        if not self.account.connected():
            return []
        own = self.account.playlists()
        return [{**p, "url": f"https://www.youtube.com/playlist?list={p['id']}"} for p in SPECIAL + own]
