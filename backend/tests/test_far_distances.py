"""The spacecraft list must show the same distance as the details panel (live-site test, Dec 2026).

The list used the registry's weekly discovery values, so Mars craft read 1.057 AU in the list and
1.050 AU in the details. The list now recomputes distances for the moment of the request.
"""

import asyncio
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from app.services import far_distances, horizons_service
from app.services.horizons_service import GEOCENTRIC, HELIOCENTRIC, series_key

AU = 149_597_870.7


def _bundle() -> dict:
    days = ["2026-12-14T00:00:00Z", "2026-12-15T00:00:00Z", "2026-12-16T00:00:00Z"]
    hours = ["2026-12-15T12:00:00Z", "2026-12-15T13:00:00Z"]
    return {"generated_at": "2026-12-14T00:00:00Z", "series": {
        # Earth at 1 AU on x; the craft 1.05 AU further out on x, both still.
        series_key("399", HELIOCENTRIC, "ECLIPTIC", "1 d"): {"start": days[0], "stop": days[-1],
            "samples": [[day, AU, 0, 0, 0, 0, 0] for day in days]},
        series_key(-74, HELIOCENTRIC, "ECLIPTIC", "1 d"): {"start": days[0], "stop": days[-1],
            "samples": [[day, 2.05 * AU, 0, 0, 0, 0, 0] for day in days]},
        series_key("32", GEOCENTRIC, "FRAME", "1 h"): {"start": hours[0], "stop": hours[-1],
            "samples": [[hour, 1_500_000, 0, 0, 0, 0, 0] for hour in hours]},
        # JWST moves 2,000 km in the hour; halfway through it is 1,000 km along.
        series_key(-170, GEOCENTRIC, "FRAME", "1 h"): {"start": hours[0], "stop": hours[-1],
            "samples": [[hours[0], 1_500_000, 400_000, 0, 0, 0, 0], [hours[1], 1_500_000, 402_000, 0, 0, 0, 0]]},
    }}


class ListDistanceTest(unittest.TestCase):
    def setUp(self):
        bundle = _bundle()

        async def fake_bundle():
            return bundle

        patcher = patch.object(horizons_service, "_precomputed_bundle", fake_bundle)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.at = datetime(2026, 12, 15, 12, 30, tzinfo=timezone.utc)

    def test_deep_space_distance_is_recomputed_for_now(self):
        stale = {"id": -74, "classification": "planet-orbiter:mars", "distance_from_earth_km": 1.057 * AU}
        [entry] = asyncio.run(far_distances.deep_now([stale], self.at))
        self.assertAlmostEqual(entry["distance_from_earth_km"] / AU, 1.05, places=4)
        self.assertEqual(entry["distance_at"], "2026-12-15T12:30:00Z")

    def test_lagrange_distance_is_recomputed_for_now(self):
        stale = {"id": -170, "classification": "L2", "reference_distance_km": 404_503.0, "distance_from_earth_km": 1.0}
        [entry] = asyncio.run(far_distances.lagrange_now([stale], self.at))
        self.assertAlmostEqual(entry["reference_distance_km"], 401_000.0, places=1)

    def test_registry_value_is_kept_when_bundle_has_no_samples(self):
        entry = {"id": -999, "classification": "deep-space", "distance_from_earth_km": 5.0}
        self.assertEqual(asyncio.run(far_distances.deep_now([entry], self.at)), [entry])


if __name__ == "__main__":
    unittest.main()
