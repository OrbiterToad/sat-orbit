"""Refresh the hosted CelesTrak cache using the same parser as the API."""

import asyncio
from datetime import datetime, timezone

from app.services import tle_service


async def refresh() -> None:
    await tle_service.get_catalog("celestrak")
    if tle_service._last_fetch_error is not None:
        raise RuntimeError("CelesTrak refresh stopped after an upstream error.") from tle_service._last_fetch_error
    missing_groups = set(tle_service.CELESTRAK_GROUPS) - tle_service._group_fetched_at.keys()
    if missing_groups:
        raise RuntimeError(f"No CelesTrak data for {', '.join(sorted(missing_groups))}.")
    now = datetime.now(timezone.utc)
    print(f"CelesTrak cache verified at {now.isoformat()}.")


if __name__ == "__main__":
    asyncio.run(refresh())
