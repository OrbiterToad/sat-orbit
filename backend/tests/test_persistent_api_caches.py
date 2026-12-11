import asyncio
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx

from app.services import gibs_service, mission_summary_service, nasa_image_service


class FakeResponse:
    def __init__(self, payload=None, content=b""):
        self.payload = payload or {}
        self.content = content

    def raise_for_status(self):
        return None

    def json(self):
        return self.payload


class FakeAsyncClient:
    def __init__(self, response):
        self.response = response

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return None

    async def get(self, *_args, **_kwargs):
        if isinstance(self.response, Exception):
            raise self.response
        return self.response


class PersistentApiCacheTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.cache_dir = Path(self.temporary_directory.name)
        nasa_image_service._cache.clear()
        gibs_service._cache.clear()
        mission_summary_service._cache.clear()

    def tearDown(self):
        self.temporary_directory.cleanup()

    async def test_nasa_negative_result_survives_memory_clear_and_stale_result_survives_outage(self):
        with patch.object(nasa_image_service, "CACHE_DIR", self.cache_dir), patch.object(
            nasa_image_service.httpx, "AsyncClient"
        ) as client:
            client.return_value = FakeAsyncClient(
                FakeResponse({"collection": {"items": []}})
            )
            first = await nasa_image_service.get_spacecraft_image(123, "Test satellite")
            self.assertFalse(first["available"])
            nasa_image_service._cache.clear()
            second = await nasa_image_service.get_spacecraft_image(123, "Test satellite")
            self.assertEqual(first, second)
            client.assert_called_once()

            expired_at = datetime.now(timezone.utc) - timedelta(hours=25)
            nasa_image_service._cache[123] = (expired_at, first)
            nasa_image_service.write_cache(self.cache_dir / "123.json", expired_at, first)
            nasa_image_service._cache.clear()
            client.return_value = FakeAsyncClient(httpx.ConnectError("offline"))
            self.assertEqual(
                first,
                await nasa_image_service.get_spacecraft_image(123, "Test satellite"),
            )

    async def test_gibs_cache_is_separated_by_requested_date(self):
        first_day = date(2026, 12, 1)
        second_day = date(2026, 12, 2)
        metadata = b"""<Capabilities xmlns="http://www.opengis.net/wmts/1.0"><Contents><Layer><Dimension><Domain>2026-11-01/2026-12-10/P1D</Domain></Dimension></Layer></Contents></Capabilities>"""
        with patch.object(gibs_service, "CACHE_DIR", self.cache_dir), patch.object(
            gibs_service.httpx, "AsyncClient"
        ) as client:
            client.return_value = FakeAsyncClient(FakeResponse(content=metadata))
            first = await gibs_service.get_gibs_imagery(25994, datetime(2026, 12, 1, tzinfo=timezone.utc))
            gibs_service._cache.clear()
            self.assertEqual(
                first,
                await gibs_service.get_gibs_imagery(25994, datetime(2026, 12, 1, tzinfo=timezone.utc)),
            )
            self.assertEqual(
                second_day.isoformat(),
                (await gibs_service.get_gibs_imagery(25994, datetime(2026, 12, 2, tzinfo=timezone.utc)))[
                    "requested_date"
                ],
            )
            self.assertEqual(2, client.call_count)

    async def test_mission_summary_is_persisted_and_expired_copy_is_used_on_failure(self):
        result = {"summary": None, "source_url": None}
        with patch.object(mission_summary_service, "CACHE_DIR", self.cache_dir), patch.object(
            mission_summary_service, "_fetch_summary", new=AsyncMock(return_value=result)
        ) as fetch:
            first = await mission_summary_service.get_mission_summary(123, "2020-001A")
            mission_summary_service._cache.clear()
            self.assertEqual(first, await mission_summary_service.get_mission_summary(123, "2020-001A"))
            fetch.assert_awaited_once()

            expired_at = datetime.now(timezone.utc) - timedelta(days=8)
            mission_summary_service._cache[(123, "2020-001A")] = (expired_at, result)
            mission_summary_service.write_cache(
                self.cache_dir / "123-2020-001A.json", expired_at, result
            )
            mission_summary_service._cache.clear()
            fetch.side_effect = httpx.ConnectError("offline")
            self.assertEqual(result, await mission_summary_service.get_mission_summary(123, "2020-001A"))


if __name__ == "__main__":
    unittest.main()
