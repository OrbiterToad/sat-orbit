"""Regression tests for the data accuracy hunt of December 2026."""

import asyncio
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import httpx
import numpy as np

from app.services import deep_space_service, far_distances, horizons_service, lagrange_service
from app.services import mission_summary_service as summaries
from app.services.horizons_service import HELIOCENTRIC, series_key

AU = 149_597_870.7
DAYS = [datetime(2026, 12, day, tzinfo=timezone.utc) for day in (14, 15, 16)]
MARS_X, MARS_VY = 1.6 * AU, 24.0


def _still(x: float, vy: float = 0.0) -> dict:
    """Daily samples of a body moving along y, at y = 0 on 15 December."""
    return {"samples": [{"t": day.isoformat(), "r": [x, vy * 86_400 * (index - 1), 0.0], "v": [0.0, vy, 0.0]} for index, day in enumerate(DAYS)]}


class NearPlanetTests(unittest.TestCase):
    def test_orbiter_details_use_its_fine_position_at_the_planet(self):
        # A circular orbit of 3,700 km around Mars. The craft's own daily samples are 30,000 km off on purpose.
        at = DAYS[1] + timedelta(minutes=30)
        gm = deep_space_service.PLANET_BY_KEY["mars"]["gm"]
        radius, speed = 3_700.0, (gm / 3_700.0) ** 0.5
        coarse = _still(MARS_X + 30_000)["samples"]
        trajectory = {
            "times": [s["t"] for s in coarse], "positions_km": [s["r"] for s in coarse], "velocities_km_s": [s["v"] for s in coarse],
            "fetched_at": DAYS[0].isoformat(), "cache_stale": False,
        }
        fine = {"samples": [{"t": DAYS[1].isoformat(), "r": [radius, 0.0, 0.0], "v": [0.0, speed, 0.0]}]}
        with patch.object(deep_space_service, "spacecraft_trajectory", AsyncMock(return_value=trajectory)), \
                patch.object(deep_space_service, "heliocentric", AsyncMock(side_effect=lambda body, *_: _still(AU) if body == "399" else _still(MARS_X, MARS_VY))), \
                patch.object(horizons_service, "get_vectors", AsyncMock(return_value=fine)):
            metrics = asyncio.run(deep_space_service.spacecraft_metrics(-74, "planet-orbiter:mars", at))
        angle = speed / radius * 1800
        position = np.array([MARS_X + radius * np.cos(angle), MARS_VY * 1800 + radius * np.sin(angle), 0.0])
        velocity = np.array([-speed * np.sin(angle), MARS_VY + speed * np.cos(angle), 0.0])
        self.assertAlmostEqual(metrics["distance_from_earth_km"], np.linalg.norm(position - [AU, 0, 0]), delta=2)
        self.assertAlmostEqual(metrics["heliocentric_speed_km_s"], np.linalg.norm(velocity), places=3)

    def test_list_gives_an_orbiter_its_planets_distance(self):
        def series(x):
            return {"start": DAYS[0].isoformat(), "stop": DAYS[-1].isoformat(), "samples": [[day.isoformat(), x, 0, 0, 0, 0, 0] for day in DAYS]}

        bundle = {"generated_at": DAYS[0].isoformat(), "series": {
            series_key(body, HELIOCENTRIC, "ECLIPTIC", "1 d"): series(x)
            for body, x in (("399", AU), ("499", MARS_X), (-74, MARS_X + 30_000), (-61, MARS_X + 4_000_000))
        }}
        entries = [{"id": body, "classification": "planet-orbiter:mars", "distance_from_earth_km": 1.0} for body in (-74, -61)]
        with patch.object(horizons_service, "_precomputed_bundle", AsyncMock(return_value=bundle)):
            near, far = asyncio.run(far_distances.deep_now(entries, DAYS[1]))
        self.assertAlmostEqual(near["distance_from_earth_km"], MARS_X - AU, delta=1)
        self.assertAlmostEqual(far["distance_from_earth_km"], MARS_X + 4_000_000 - AU, delta=1)


class MissionTextTests(unittest.TestCase):
    def fetch(self, query: dict) -> dict:
        response = httpx.Response(200, json={"query": query}, request=httpx.Request("GET", "https://example.test"))
        with patch.object(summaries, "_find_title", AsyncMock(return_value=("Q1", "Amazonas 3"))), \
                patch.object(httpx.AsyncClient, "get", AsyncMock(return_value=response)):
            return asyncio.run(summaries._fetch_summary(39078, None))

    def test_a_redirect_to_another_subject_is_not_used(self):
        page = {"pageid": 1, "extract": "Hispasat is an operator.", "pageprops": {"wikibase_item": "Q2"}}
        redirects = [{"from": "Amazonas 3", "to": "Hispasat"}]
        self.assertIsNone(self.fetch({"redirects": redirects, "pages": [page]})["summary"])

    def test_a_redirect_to_the_same_subject_is_used(self):
        page = {"pageid": 1, "extract": "Amazonas 3 is a satellite.", "pageprops": {"wikibase_item": "Q1"}}
        redirects = [{"from": "Amazonas 3", "to": "Amazonas-3"}]
        self.assertEqual("Amazonas 3 is a satellite.", self.fetch({"redirects": redirects, "pages": [page]})["summary"])


class CosparTests(unittest.TestCase):
    def test_wrong_and_missing_horizons_ids_are_corrected(self):
        registry = {"spacecraft": [{"id": -43, "cospar_id": None}, {"id": -70007, "cospar_id": "2022-156F"}, {"id": -31, "cospar_id": "1977-084A"}]}
        lagrange_service._correct_cospar_ids(registry)
        self.assertEqual(["2025-215A", None, "1977-084A"], [entry["cospar_id"] for entry in registry["spacecraft"]])


if __name__ == "__main__":
    unittest.main()
