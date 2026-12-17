import asyncio
import unittest
from unittest.mock import AsyncMock, patch

import httpx

from app import main
from app.services import horizons_service, lagrange_service

REGISTRY = {
    "discovered_at": "2026-12-15T16:26:00Z",
    "spacecraft": [
        {"id": -170, "name": "James Webb Space Telescope", "cospar_id": None, "classification": "L2"},
        {"id": -31, "name": "Voyager 1", "cospar_id": None, "classification": "deep-space"},
        {"id": -135, "name": "DART", "cospar_id": None, "classification": "deep-space"},
    ],
}
STATUS = {"status": "ready", "discovered_at": REGISTRY["discovered_at"], "progress": None}


def get(path: str) -> httpx.Response:
    async def call():
        transport = httpx.ASGITransport(app=main.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.get(path)
    return asyncio.run(call())


class FarRouteCheckTests(unittest.TestCase):
    def setUp(self):
        patcher = patch.object(lagrange_service, "get_registry", AsyncMock(return_value=(REGISTRY, STATUS)))
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_trajectories_only_for_listed_spacecraft(self):
        # 399 (Earth) or random IDs used to go straight to a live JPL Horizons query.
        with patch.object(lagrange_service, "spacecraft_trajectory", AsyncMock()) as lagrange_path, \
                patch.object(main.deep_space_service, "spacecraft_trajectory", AsyncMock()) as deep_path:
            self.assertEqual(404, get("/api/lagrange/spacecraft/399/trajectory").status_code)
            self.assertEqual(404, get("/api/lagrange/spacecraft/-31/trajectory").status_code)
            self.assertEqual(404, get("/api/deep-space/spacecraft/499/trajectory").status_code)
            self.assertEqual(404, get("/api/deep-space/spacecraft/-170/trajectory").status_code)
        lagrange_path.assert_not_awaited()
        deep_path.assert_not_awaited()

    def test_lagrange_details_refuse_deep_space_craft(self):
        self.assertEqual(404, get("/api/lagrange/spacecraft/-31").status_code)

    def test_deep_space_list_leaves_out_craft_without_ephemeris(self):
        # DART was listed but every view of it returned 404.
        with patch.object(horizons_service, "_precomputed", {"no_ephemeris": ["-135|500@10|ECLIPTIC|1 d"]}), \
                patch.object(main.far_distances, "deep_now", AsyncMock(side_effect=lambda entries, _at: entries)):
            response = get("/api/deep-space/spacecraft")
        self.assertEqual([-31], [entry["id"] for entry in response.json()["spacecraft"]])

    def test_metadata_rejects_impossible_norad_ids(self):
        with patch.object(main, "get_discos_metadata", AsyncMock()) as discos:
            self.assertEqual(422, get("/api/satellites/-1/metadata").status_code)
            self.assertEqual(422, get("/api/satellites/0/metadata").status_code)
        discos.assert_not_awaited()


class HorizonsCooldownTests(unittest.TestCase):
    def setUp(self):
        horizons_service._cooldown_until = 0.0
        horizons_service._consecutive_failures = 0
        horizons_service._last_request_started = 0.0

    def test_one_failure_does_not_start_the_cooldown(self):
        class Down:
            def __init__(self, *_args, **_kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *_):
                return None

            async def get(self, *_args, **_kwargs):
                raise httpx.ConnectTimeout("")

        with patch.object(horizons_service.httpx, "AsyncClient", Down), \
                patch.object(horizons_service, "MIN_REQUEST_INTERVAL_SECONDS", 0):
            for expected_cooldown in (False, False, True):
                with self.assertRaises(horizons_service.HorizonsUnavailable):
                    asyncio.run(horizons_service._request({}))
                self.assertEqual(expected_cooldown, horizons_service._cooldown_until > 0)

    def test_batch_jobs_retry_after_an_outage(self):
        call = AsyncMock(side_effect=[horizons_service.HorizonsUnavailable("down"), {"r": [1, 2, 3]}])
        result = asyncio.run(horizons_service.with_retries(call, wait_seconds=0))
        self.assertEqual({"r": [1, 2, 3]}, result)
        self.assertEqual(2, call.await_count)


if __name__ == "__main__":
    unittest.main()
