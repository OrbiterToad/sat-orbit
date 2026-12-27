"""When each outside data source last answered, and whether its last try failed.

Services call `ok(source)` after a successful request and `failed(source, reason)`
when one fails. The notes live in memory only, so they start empty whenever the
server restarts (Render's free plan sleeps after a quiet spell). Sources whose
data comes from a saved file also report the file's age, which survives restarts.
"""

from dataclasses import dataclass
from datetime import datetime, timezone

# Keys, in the order the About tab lists them.
SOURCES = (
    "celestrak",
    "horizons",
    "discos",
    "nasa_images",
    "commons",
    "wikipedia",
    "usage_save",
)


@dataclass
class _Record:
    last_ok: datetime | None = None
    last_failure: datetime | None = None
    last_error: str | None = None


_records: dict[str, _Record] = {}
STARTED_AT = datetime.now(timezone.utc)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def ok(source: str) -> None:
    _records.setdefault(source, _Record()).last_ok = _now()


def failed(source: str, reason: str) -> None:
    record = _records.setdefault(source, _Record())
    record.last_failure = _now()
    record.last_error = reason[:160]


def describe(exc: BaseException) -> str:
    """A short, visitor-safe reason for a failed request (no URLs or keys)."""
    reason = getattr(exc, "visitor_reason", None)
    if reason:
        return reason
    response = getattr(exc, "response", None)
    status = getattr(response, "status_code", None)
    if status:
        return f"HTTP {status}"
    name = type(exc).__name__
    if "Timeout" in name:
        return "Timed out"
    if "Connect" in name:
        return "Could not connect"
    if isinstance(exc, ValueError):
        return "Unreadable reply"
    return "Request failed"


def record(source: str) -> dict:
    entry = _records.get(source, _Record())
    return {
        "last_ok": entry.last_ok.isoformat() if entry.last_ok else None,
        "last_failure": entry.last_failure.isoformat() if entry.last_failure else None,
        "last_error": entry.last_error,
    }


def status_for(entry: dict, data_at: datetime | None = None, stale_after_seconds: float | None = None) -> str:
    """ok, stale, failed or unknown. A failure counts only if nothing has worked since."""
    last_ok = datetime.fromisoformat(entry["last_ok"]) if entry.get("last_ok") else None
    last_failure = datetime.fromisoformat(entry["last_failure"]) if entry.get("last_failure") else None
    if last_failure and (last_ok is None or last_failure > last_ok):
        return "failed"
    if data_at and stale_after_seconds and (_now() - data_at).total_seconds() > stale_after_seconds:
        return "stale"
    if last_ok or data_at:
        return "ok"
    return "unknown"


def reset() -> None:
    _records.clear()
