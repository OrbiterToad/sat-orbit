"""The data health report behind the About tab's "Data sources" card."""

from datetime import datetime, timezone

from app.services import horizons_service, source_health, tle_service, usage_counts

HOUR = 3600


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _row(key: str, label: str, provider: str, *, data_at: datetime | None = None,
         stale_after: float | None = None, note: str | None = None) -> dict:
    entry = source_health.record(key)
    return {
        "id": key,
        "label": label,
        "provider": provider,
        "data_at": _iso(data_at),
        **entry,
        "status": source_health.status_for(entry, data_at, stale_after),
        "note": note,
    }


def report() -> dict:
    celestrak_at = tle_service.last_synced_at()
    trajectories_at = horizons_service.trajectories_generated_at()
    saved_at = usage_counts.counts.saved_at
    usage_row = _row(
        "usage_save", "Usage counts save", "GitHub",
        data_at=datetime.fromisoformat(saved_at) if saved_at else None,
    )
    if not usage_counts.token_configured():
        usage_row.update(status="off", note="Not saved: counts reset when the server restarts.")

    return {
        "server_started_at": _iso(source_health.STARTED_AT),
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "sources": [
            _row("celestrak", "Satellite orbits", "CelesTrak", data_at=celestrak_at, stale_after=6 * HOUR),
            _row("horizons", "Far spacecraft paths", "JPL Horizons", data_at=trajectories_at,
                 stale_after=horizons_service.PRECOMPUTED_MAX_AGE_SECONDS,
                 note=None if trajectories_at else "Weekly trajectory file not loaded yet."),
            _row("discos", "Satellite facts", "ESA DISCOS"),
            _row("nasa_images", "Spacecraft photos", "NASA Image Library"),
            _row("commons", "Spacecraft photos", "Wikimedia Commons"),
            _row("wikipedia", "Mission summaries", "Wikipedia"),
            usage_row,
        ],
    }
