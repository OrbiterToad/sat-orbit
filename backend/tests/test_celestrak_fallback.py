import asyncio
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

from app.services import tle_service
from app.services.tle_service import DEMO_TLES


def run_with_state(group_age_hours: float | None, last_fallback: float = 0.0):
    """Run _maybe_start_direct_fallback with the newest group `group_age_hours` old; return whether it started."""
    fallback = AsyncMock()
    fetched = {} if group_age_hours is None else {"visual": datetime.now(timezone.utc) - timedelta(hours=group_age_hours)}

    async def go():
        tle_service._maybe_start_direct_fallback()
        if tle_service._direct_fallback_task:
            await tle_service._direct_fallback_task

    with patch.object(tle_service, "_group_fetched_at", fetched), patch.object(tle_service, "_direct_fallback", fallback), \
            patch.object(tle_service, "_last_direct_fallback", last_fallback), patch.object(tle_service, "_direct_fallback_task", None):
        asyncio.run(go())
    return fallback.await_count == 1


class DirectFallbackTests(unittest.TestCase):
    def test_starts_when_snapshot_data_is_old(self):
        # GitHub skipped the scheduled snapshot job for 9 hours on 17 Dec 2026.
        self.assertTrue(run_with_state(9))
        self.assertTrue(run_with_state(None))

    def test_waits_while_data_is_fresh(self):
        self.assertFalse(run_with_state(3))

    def test_at_most_once_per_interval(self):
        recent = tle_service.time.monotonic() - 60
        self.assertFalse(run_with_state(9, last_fallback=recent))

    def test_starting_the_github_job_skips_the_direct_fetch(self):
        # CelesTrak connections from Render timed out, so the GitHub job is asked to refresh first.
        fetch = AsyncMock()
        with patch.object(tle_service, "_dispatch_refresh_workflow", AsyncMock(return_value=True)), \
                patch.object(tle_service, "_fetch_group", fetch):
            asyncio.run(tle_service._direct_fallback())
        fetch.assert_not_awaited()

    def test_fallback_applies_groups_and_publishes(self):
        fresh = [DEMO_TLES[0]]
        publish = AsyncMock()
        with patch.object(tle_service, "CELESTRAK_GROUPS", ("stations",)), \
                patch.object(tle_service, "_fetch_group", AsyncMock(return_value=fresh)), \
                patch.object(tle_service, "_publish_snapshot", publish), \
                patch.object(tle_service, "_dispatch_refresh_workflow", AsyncMock(return_value=False)), \
                patch.object(tle_service, "_group_ids", {}), patch.object(tle_service, "_group_fetched_at", {}), \
                patch.object(tle_service, "_save_disk_cache"):
            asyncio.run(tle_service._direct_fallback())
            self.assertEqual([25544], tle_service._group_ids["stations"])
        publish.assert_awaited_once()
        self.assertIn("stations", publish.await_args.args[0]["groups"])

    def test_no_publish_without_a_token(self):
        with patch.dict(tle_service.os.environ, {"TLE_GITHUB_TOKEN": "", "USAGE_GITHUB_TOKEN": ""}), \
                patch.object(tle_service.httpx, "AsyncClient") as client:
            asyncio.run(tle_service._publish_snapshot({}))
        client.assert_not_called()


if __name__ == "__main__":
    unittest.main()
