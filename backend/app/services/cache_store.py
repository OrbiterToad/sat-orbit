import json
import os
from datetime import datetime, timezone
from pathlib import Path


def read_cache(path: Path) -> tuple[datetime, dict] | None:
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
        fetched_at = datetime.fromisoformat(saved["fetched_at"].replace("Z", "+00:00"))
        value = saved["value"]
        if fetched_at.tzinfo is None or not isinstance(value, dict):
            return None
        return fetched_at, value
    except (FileNotFoundError, OSError, ValueError, KeyError, TypeError):
        return None


def write_cache(path: Path, fetched_at: datetime, value: dict) -> None:
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "fetched_at": fetched_at.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
            "value": value,
        }
        temporary = path.with_suffix(path.suffix + ".tmp")
        temporary.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
        os.replace(temporary, path)
    except OSError:
        return
