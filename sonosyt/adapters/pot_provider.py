"""The PO-token provider: keeps YouTube from taking the server for a bot.

YouTube increasingly wants proof ("PO tokens") that a request comes from a real
player. bgutil-ytdlp-pot-provider makes them without any sign-in; its yt-dlp
plugin asks the local provider server (port 4416) whenever yt-dlp needs one.
The Docker image ships both, and sonosyt runs and restarts the server.
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import subprocess
import threading
import time
import urllib.request
from pathlib import Path

log = logging.getLogger(__name__)
PORT = 4416   # where the yt-dlp plugin looks by default


def ping(port: int = PORT, timeout: float = 2.0) -> dict | None:
    """The provider's answer ({"version", "server_uptime"}), or None if none runs."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/ping", timeout=timeout) as resp:
            return json.loads(resp.read())
    except (OSError, ValueError):
        return None


class PotProvider:
    def __init__(self, home: str | os.PathLike, deno: str = "deno", port: int = PORT,
                 popen=subprocess.Popen, sleep=time.sleep, ping=ping):
        self.home = Path(home)
        self.deno = deno
        self.port = port
        self.popen = popen
        self.sleep = sleep
        self.ping = ping
        self.stopped = threading.Event()

    def available(self) -> bool:
        return (self.home / "server" / "src" / "main.ts").is_file() and bool(shutil.which(self.deno))

    def command(self) -> list[str]:
        return [self.deno, "run", "--cached-only", "--allow-env", "--allow-net", "--allow-ffi=.", "--allow-read=.",
                "../src/main.ts", "--port", str(self.port), "--host", "127.0.0.1"]

    def start(self) -> bool:
        if not self.available():
            log.info("PO-token provider not installed; YouTube may ask for bot checks more often")
            return False
        threading.Thread(target=self.run, name="pot-provider", daemon=True).start()
        return True

    def run(self) -> None:
        """Keep the provider running; another one already on the port is fine too."""
        backoff = 5
        while not self.stopped.is_set():
            if self.ping(self.port):
                self.sleep(60)   # one runs (perhaps a separate container): use that
                continue
            if self.stopped.is_set():
                return
            env = {**os.environ, "DENO_NO_UPDATE_CHECK": "1", "DENO_NO_PROMPT": "1"}
            started = time.monotonic()
            try:
                proc = self.popen(self.command(), cwd=self.home / "server" / "node_modules", env=env,
                                  stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            except OSError as exc:
                log.warning("PO-token provider does not start: %s", exc)
                return
            log.info("PO-token provider started (port %s)", self.port)
            _, err = proc.communicate()
            if self.stopped.is_set():
                return
            lines = (err or b"").decode("utf-8", "replace").strip().splitlines()
            log.warning("PO-token provider stopped (%s): %s", proc.returncode, lines[-1] if lines else "")
            backoff = 5 if time.monotonic() - started > 600 else min(300, backoff * 2)
            self.sleep(backoff)
