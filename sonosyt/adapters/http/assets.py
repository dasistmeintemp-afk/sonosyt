"""The web UI's files: the page, its styles and its script modules.

Styles are written as small files, one topic each (web/css/NN-*.css), and
served joined as one stylesheet, in the order of their numbers. The script is
a set of ES modules (web/js/*.js, entry: main.js) that the browser loads
itself - no build step. The version in the page's URLs makes browsers and the
Android app fetch everything anew after an update; modules are always
revalidated.
"""

from __future__ import annotations

import re
from functools import cache
from importlib import resources

WEB = resources.files(__package__).joinpath("web")
CSS = "text/css; charset=utf-8"
JS = "text/javascript; charset=utf-8"
MODULE = re.compile(r"^/js/([a-z0-9][a-z0-9-]*\.js)$")


@cache
def stylesheet() -> bytes:
    """All files of web/css, in order, each introduced by its name."""
    parts = sorted((f for f in WEB.joinpath("css").iterdir() if f.name.endswith(".css")), key=lambda f: f.name)
    return b"\n".join(f"/* {f.name} */\n".encode() + f.read_bytes() for f in parts)


@cache
def module(path: str) -> bytes | None:
    """A script module by its URL path (/js/name.js), or None if there is none."""
    m = MODULE.match(path)
    if not m:
        return None
    file = WEB.joinpath("js").joinpath(m.group(1))
    return file.read_bytes() if file.is_file() else None


@cache
def page(version: str) -> bytes:
    return WEB.joinpath("index.html").read_bytes().replace(b"{{version}}", version.encode())
