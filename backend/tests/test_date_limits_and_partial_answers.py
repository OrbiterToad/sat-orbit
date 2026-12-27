import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

import httpx
import numpy as np

from app import main
from app.services import deep_space_service, horizons_service
from test_far_route_checks import get


class DateLimitTests(unittest.TestCase):
    def test_catalogue_positions_refuse_years_that_would_tie_up_the_server(self):
        with patch.object(main, "catalogue_positions") as propagate:
            for year in ("0001", "1950", "2100", "9999"):
                self.assertEqual(422, get(f"/api/satellites/positions?at={year}-06-01T00:00:00Z").status_code, year)
        propagate.assert_not_called()

    def test_extreme_far_dates_are_refused_not_server_errors(self):
        paths = ("/api/deep-space/planets", "/api/deep-space/moons", "/api/deep-space/dwarf-planets", "/api/lagrange/points")
        for path in paths:
            for at in ("0001-01-01T00:00:00Z", "2700-01-01T00:00:00Z", "9999-12-31T00:00:00Z"):
                self.assertEqual(422, get(f"{path}?at={at}").status_code, (path, at))

    def test_a_date_that_overflows_when_shifted_to_utc_is_refused(self):
        response = get("/api/satellites/25544/position?at=9999-12-31T23:00:00-05:00&source=sample")
        self.assertEqual(422, response.status_code)

    def test_bodies_without_positions_are_not_reported_as_an_outage(self):
        with patch.object(main.moon_service, "moons_trajectory", AsyncMock(side_effect=horizons_service.NoEphemeris("none"))):
            self.assertEqual(404, get("/api/deep-space/moons?at=2400-01-01T00:00:00Z").status_code)


class PartialAnswerTests(unittest.IsolatedAsyncioTestCase):
    async def test_details_survive_a_missing_orbit(self):
        # Mars Odyssey, December 2026: distances from the weekly file, but no orbit around Mars from Horizons.
        at = datetime(2026, 12, 26, 12, tzinfo=timezone.utc)
        days = [datetime(2026, 12, day, tzinfo=timezone.utc).isoformat() for day in (25, 27)]
        series = {"times": days, "positions_km": np.full((2, 3), 1e8).tolist(), "velocities_km_s": np.ones((2, 3)).tolist()}
        trajectory = {**series, "fetched_at": days[0], "cache_stale": False}
        earth = {"samples": [{"t": day, "r": [0.0, 0.0, 1e8], "v": [0.0, 1.0, 0.0]} for day in days]}
        mars = {"samples": [{"t": day, "r": [1e8, 1e8, 1e8], "v": [1.0, 1.0, 1.0]} for day in days]}
        with patch.object(deep_space_service, "spacecraft_trajectory", AsyncMock(return_value=trajectory)), \
                patch.object(deep_space_service, "heliocentric", AsyncMock(side_effect=lambda body, *_: earth if body == "399" else mars)), \
                patch.object(horizons_service, "get_vectors", AsyncMock(side_effect=horizons_service.NoEphemeris("none"))):
            metrics = await deep_space_service.spacecraft_metrics(-53, "planet-orbiter:mars", at)
        self.assertIsNone(metrics["planet_orbit"])
        self.assertGreater(metrics["distance_from_earth_km"], 0)
        self.assertIsNone(metrics["heliocentric_speed_km_s"])


class ImageCachingTests(unittest.TestCase):
    def answer(self, failed: bool) -> httpx.Response:
        photo = {"title": "Viking 1", "image_url": "https://example.test/a.jpg"}
        nasa = httpx.ConnectError("offline") if failed else {"results": [photo], "message": None}

        async def load(key, fetch):
            if key[2] == "nasa-photos" and failed:
                raise nasa
            return {"results": [photo], "message": None}

        with patch("app.services.satellite_images_service._load_cached", load):
            return get("/api/far/sites/images?name=Viking 1")

    def test_an_answer_missing_a_source_is_not_kept_by_browsers(self):
        response = self.answer(failed=True)
        self.assertEqual(200, response.status_code)
        self.assertEqual("no-store", response.headers["cache-control"])
        self.assertNotIn("incomplete", response.json())

    def test_a_complete_answer_is_kept(self):
        self.assertIn("max-age=86400", self.answer(failed=False).headers["cache-control"])


if __name__ == "__main__":
    unittest.main()
