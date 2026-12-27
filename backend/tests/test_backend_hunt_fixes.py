"""Regression tests for the backend and feed hunt of 27 December 2026."""

import asyncio
import json
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import httpx
import numpy as np

from app import main
from app.services import (
    compute, deep_space_service, discos_service, github_jobs, horizons_service, lagrange_service, satellite_images_service,
    spacecraft_build, tle_service,
)
from app.services.tle_service import TLE
from test_far_route_checks import REGISTRY, STATUS, get

UTC = timezone.utc
RealClient = httpx.AsyncClient


def answering(handler):
    """An httpx.AsyncClient whose requests are answered by `handler`."""
    return lambda **options: RealClient(transport=httpx.MockTransport(handler), **{k: v for k, v in options.items() if k != "transport"})


def samples(start, step, count, position, velocity):
    return {"fetched_at": "2026-12-21T00:00:00Z", "cache_stale": False, "samples": [
        {"t": (start + step * i).isoformat().replace("+00:00", "Z"), "r": position((step * i).total_seconds()), "v": velocity((step * i).total_seconds())}
        for i in range(count)]}


class LaunchTimeSamplingTests(unittest.TestCase):
    def test_flyby_is_found_when_the_craft_is_not_sampled_at_midnight(self):
        # ESCAPADE and MMX: daily samples at their launch's time of day never matched the planets' midnight ones.
        launch = datetime(2026, 11, 13, 21, 38, tzinfo=UTC)

        async def vectors(command, start, stop, step="1 h", center="", **_):
            if "@10" not in center:  # planet-centred samples of the pass
                return samples(start, timedelta(hours=1), int((stop - start) / timedelta(hours=1)) + 1, lambda s: [1e5 + 5 * s, 0, 0], lambda s: [5, 0, 0])
            if command == -9:  # passes Earth, which stands still at 1.5e8 km, on day 10
                return samples(launch, timedelta(days=1), 60, lambda s: [1.5e8, 2e5, (s / 86400 - 10) * 1e6], lambda s: [0, 0, 1e6 / 86400])
            place = 1.5e8 if command == "399" else 9e9
            return samples(datetime(2026, 11, 1, tzinfo=UTC), timedelta(days=1), 100, lambda s: [place, 0, 0], lambda s: [0, 0, 0])

        with patch.object(horizons_service, "get_vectors", vectors):
            found = asyncio.run(deep_space_service.flybys(-9, datetime(2026, 12, 1, tzinfo=UTC)))["flybys"]
        self.assertEqual(["earth"], [flyby["planet"] for flyby in found])

    def test_long_stay_near_a_planet_is_cut_around_its_closest_day(self):
        distances = np.abs(np.arange(300) - 200) * 1e4
        self.assertEqual((180, 220), deep_space_service.limit_window(0, 299, distances))
        self.assertEqual((3, 12), deep_space_service.limit_window(3, 12, distances))

    def lagrange_vectors(self, craft_start, hours):
        async def vectors(command, start, stop, step="1 h", **_):
            if command == -211:
                if not hours:
                    raise horizons_service.NoEphemeris("none")
                return samples(craft_start, timedelta(hours=1), hours, lambda s: [1.5e6, s, 0], lambda s: [0, 1, 0])
            return samples(start, timedelta(hours=1), 24 * 120 + 1, lambda s: [-1.5e8, -30 * s, 0], lambda s: [0, -30, 0])
        return vectors

    def test_lagrange_craft_sampled_off_the_hour_keeps_its_path(self):
        # Roman, launched 20:03 on 18 July 2026: every sample was dropped and the route answered 500.
        with patch.object(horizons_service, "get_vectors", self.lagrange_vectors(datetime(2026, 7, 18, 20, 13, tzinfo=UTC), 500)):
            path = asyncio.run(lagrange_service.spacecraft_trajectory(-211, datetime(2026, 8, 20, tzinfo=UTC)))
        self.assertEqual(500, len(path["times"]))

    def test_no_position_after_the_last_sample(self):
        # IMAP's data ended on 3 January 2027, yet 15 February repeated its last position.
        start = datetime(2026, 12, 20, tzinfo=UTC)
        with patch.object(horizons_service, "get_vectors", self.lagrange_vectors(start, 240)), patch.dict(lagrange_service._computed, clear=True):
            after = asyncio.run(lagrange_service.spacecraft_metrics(-211, datetime(2027, 1, 20, tzinfo=UTC)))
            during = asyncio.run(lagrange_service.spacecraft_metrics(-211, datetime(2026, 12, 25, tzinfo=UTC)))
        self.assertIsNone(after["rotating_km"])
        self.assertIsNone(after["distance_from_earth_km"])
        self.assertIsNotNone(after["orbit_extent_km"])
        self.assertGreater(during["distance_from_earth_km"], 0)


class UnreadableReplyTests(unittest.TestCase):
    """An outside service sending a web page instead of data must not turn into a 500."""

    def setUp(self):
        for patcher in (
            patch.object(lagrange_service, "get_registry", AsyncMock(return_value=(
                {**REGISTRY, "spacecraft": [{**entry, "cospar_id": "1977-084A"} for entry in REGISTRY["spacecraft"]]}, STATUS))),
            patch.dict(discos_service.os.environ, {"DISCOWEB_ESA_API_KEY": "key"}),
            patch.object(discos_service, "_cospar_cache", {}), patch.object(discos_service, "_cache", {}),
            patch("app.services.discos_service.httpx.AsyncClient", answering(lambda _: httpx.Response(200, text="<html>maintenance"))),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_far_details_only_lose_the_esa_part(self):
        # `get` uses httpx too, so call the route itself.
        with patch.object(main.deep_space_service, "spacecraft_metrics", AsyncMock(return_value={"at": "now"})):
            detail = asyncio.run(main.deep_space_spacecraft_detail(-31, None, None))
        self.assertEqual({"at": "now"}, detail["metrics"])
        self.assertIsNone(detail["discos"])
        self.assertIn("unavailable", detail["discos_message"])

    def test_satellite_routes_report_an_outage(self):
        with patch.object(main.spacecraft_build, "lookup", AsyncMock(return_value=None)), self.assertRaises(main.HTTPException) as metadata:
            asyncio.run(main.satellite_metadata(25544))
        self.assertEqual(503, metadata.exception.status_code)
        with patch("app.services.gibs_service.read_cache", return_value=None), patch.dict("app.services.gibs_service._cache", clear=True), \
                self.assertRaises(main.HTTPException) as imagery:
            asyncio.run(main.satellite_imagery(25994))
        self.assertEqual(502, imagery.exception.status_code)


class CommonsRetryTests(unittest.TestCase):
    def ask(self, *replies):
        replies = list(replies)
        with patch.object(satellite_images_service.httpx, "AsyncClient", answering(lambda _: replies.pop(0))), \
                patch.object(satellite_images_service, "COMMONS_RETRY_SECONDS", (0, 0)), patch.object(satellite_images_service, "_commons_quiet_until", 0.0):
            return asyncio.run(satellite_images_service._ask_commons({}))

    def test_busy_answers_are_tried_again(self):
        busy = httpx.Response(200, json={"error": {"code": "cirrussearch-too-busy-error"}})
        self.assertEqual({"query": {}}, self.ask(httpx.Response(429), busy, httpx.Response(200, json={"query": {}})))

    def test_gives_up_in_the_end_and_other_errors_are_not_repeated(self):
        with self.assertRaises(satellite_images_service.CommonsBusy):
            self.ask(*[httpx.Response(429)] * 3)
        with self.assertRaisesRegex(ValueError, "badvalue"):
            self.ask(httpx.Response(200, json={"error": {"code": "badvalue"}}))


    def test_a_long_pause_is_not_waited_out(self):
        with self.assertRaises(satellite_images_service.CommonsBusy):
            self.ask(httpx.Response(429, headers={"Retry-After": "600"}))


class NewSatelliteBuildTests(unittest.TestCase):
    def test_six_digit_numbers_come_from_the_second_gcat_file(self):
        header = "#JCAT\tSatcat\tBus\tManufacturer\n"

        def gcat(request):
            row = "S100057\t100057\t7K-S\tRKKE\n" if "100k" in request.url.path else "S25544\t25544\tFGB\tKHRU\n"
            return httpx.Response(200, text=header + row)

        with patch.object(spacecraft_build.httpx, "AsyncClient", answering(gcat)):
            records = asyncio.run(spacecraft_build.build({25544, 100057}))["records"]
        self.assertEqual(("FGB", "7K-S"), (records["25544"]["bus"], records["100057"]["bus"]))


class DepartedSatelliteTests(unittest.TestCase):
    def test_only_old_satellites_outside_every_group_are_dropped(self):
        lines = tle_service.DEMO_TLES[0]
        now = datetime.now(UTC)

        def tle(age_days):
            return TLE("X", lines.line1, lines.line2, now - timedelta(days=age_days))

        cache = {1: tle(30), 2: tle(30), 3: tle(1), 4: tle_service.DEMO_TLES[1]}
        fetched = {group: now for group in tle_service.CELESTRAK_GROUPS}
        with patch.object(tle_service, "_cache_by_id", cache), patch.object(tle_service, "_group_ids", {"visual": [1]}), \
                patch.object(tle_service, "_group_fetched_at", fetched):
            tle_service._forget_departed()
        self.assertEqual({1, 3, 4}, set(cache))


class WeeklyDataTests(unittest.IsolatedAsyncioTestCase):
    def bundle(self, age_days):
        return {"generated_at": (datetime.now(UTC) - timedelta(days=age_days)).isoformat(), "series": {}}

    async def renew(self, held_days, published_days):
        start = AsyncMock(return_value=True)
        reply = httpx.Response(200, json=self.bundle(published_days))
        with patch.object(horizons_service, "_precomputed", self.bundle(held_days)), patch.object(horizons_service, "_precomputed_checked", 0.0), \
                patch.object(horizons_service, "PRECOMPUTED_URL", "https://example.test/b"), patch.object(horizons_service, "_bundle_etag", None), \
                patch.object(horizons_service, "PRECOMPUTED_PATH", horizons_service.Path("/dev/null/none")), \
                patch.object(horizons_service.httpx, "AsyncClient", answering(lambda _: reply)), patch.object(github_jobs, "start", start):
            served = await horizons_service._precomputed_bundle()
            await horizons_service._bundle_task
            return served, horizons_service._precomputed, start

    async def test_a_newer_bundle_is_picked_up_in_the_background(self):
        served, held, start = await self.renew(5, 0.1)
        self.assertLess(horizons_service._bundle_age_seconds(held), 86400)
        self.assertGreater(horizons_service._bundle_age_seconds(served), 4 * 86400)
        start.assert_not_awaited()

    async def test_an_overdue_bundle_starts_the_job(self):
        _, _, start = await self.renew(5, 5)
        start.assert_awaited_once()

    async def test_a_late_job_does_not_make_the_backend_rebuild_the_registry(self):
        registry = {"version": lagrange_service.REGISTRY_VERSION, "discovered_at": (datetime.now(UTC) - timedelta(days=7, hours=1)).isoformat(), "spacecraft": []}
        published, discover = AsyncMock(return_value=registry), AsyncMock()
        with patch.object(lagrange_service, "_registry", registry), patch.object(lagrange_service, "REGISTRY_URL", "https://example.test/r"), \
                patch.object(lagrange_service, "_next_registry_check", 0.0), patch.object(lagrange_service, "_fetch_published_registry", published), \
                patch.object(lagrange_service, "_run_discovery", discover), patch.object(lagrange_service, "_discovery_task", None):
            for _ in range(5):
                await lagrange_service.get_registry()
        published.assert_awaited_once()
        discover.assert_not_called()

    async def test_a_recent_run_is_not_started_again(self):
        posts = []

        def github(request):
            if request.method == "POST":
                posts.append(request)
                return httpx.Response(204)
            return httpx.Response(200, json={"workflow_runs": [{"created_at": datetime.now(UTC).isoformat()}]})

        with patch.object(github_jobs.httpx, "AsyncClient", answering(github)), patch.dict(github_jobs.os.environ, {"TLE_GITHUB_TOKEN": "t"}):
            self.assertFalse(await github_jobs.start("x.yml", unless_run_within=timedelta(hours=12)))
            self.assertTrue(await github_jobs.start("x.yml"))
        self.assertEqual(1, len(posts))


class SharedAnswerTests(unittest.IsolatedAsyncioTestCase):
    async def test_the_same_question_is_calculated_once(self):
        compute.clear()
        calls = []
        answers = await asyncio.gather(*(compute.shared_calculation("k", 60, lambda: calls.append(1) or {"a": 1}) for _ in range(5)))
        self.assertEqual([{"a": 1}] * 5, [json.loads(answer.body) for answer in answers])
        self.assertEqual(1, len(calls))


if __name__ == "__main__":
    unittest.main()
