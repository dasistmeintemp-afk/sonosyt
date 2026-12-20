"""Settings and search history shared by all devices of a household."""

from __future__ import annotations

import json

from .errors import UserError

MAX_BYTES = 16 * 1024
MAX_RECENT = 20


def normalize_prefs(data) -> dict:
    """{"settings": {...}, "recent": [...], "updated": ms} - checked and trimmed."""
    if not isinstance(data, dict):
        raise UserError("Einstellungen fehlen.")
    settings = data.get("settings") if isinstance(data.get("settings"), dict) else {}
    settings = {str(k)[:40]: v for k, v in settings.items()
                if isinstance(v, (str, int, float, bool)) or v is None}
    recent = [str(t).strip()[:200] for t in data.get("recent") or [] if str(t).strip()][:MAX_RECENT]
    try:
        updated = int(data.get("updated") or 0)
    except (TypeError, ValueError):
        updated = 0
    prefs = {"settings": settings, "recent": recent, "updated": max(0, updated)}
    if len(json.dumps(prefs)) > MAX_BYTES:
        raise UserError("Zu viele Einstellungen.")
    return prefs
