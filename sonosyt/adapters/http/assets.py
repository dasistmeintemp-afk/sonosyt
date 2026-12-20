"""The web UI's files: the page, and its styles and script put together.

The UI is written as small files, one topic each (web/css/NN-*.css,
web/js/NN-*.js). They are served as one stylesheet and one script, joined in
the order of their numbers - so they behave exactly like one file, without a
build step. The version in the URLs (?v=...) makes browsers and the Android
app fetch them anew after every update.
"""

from __future__ import annotations

from functools import lru_cache
from importlib import resources

WEB = resources.files(__package__).joinpath("web")
BUNDLES = {"/app.css": ("css", "text/css; charset=utf-8"),
           "/app.js": ("js", "text/javascript; charset=utf-8")}


@lru_cache(maxsize=None)
def bundle(folder: str) -> bytes:
    """All files of web/<folder>, in order, each introduced by its name."""
    parts = sorted((f for f in WEB.joinpath(folder).iterdir() if f.name.endswith("." + folder)),
                   key=lambda f: f.name)
    comment = ("/* {} */\n" if folder == "css" else "// ==== {} ====\n")
    return b"\n".join(comment.format(f.name).encode() + f.read_bytes() for f in parts)


@lru_cache(maxsize=None)
def page(version: str) -> bytes:
    return WEB.joinpath("index.html").read_bytes().replace(b"{{version}}", version.encode())
