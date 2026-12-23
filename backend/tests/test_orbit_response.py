import json
import unittest
from datetime import datetime, timezone

from app.services import orbital_engine
from app.services.tle_service import DEMO_TLES


class OrbitResponseTests(unittest.TestCase):
    def test_satellite_details_are_sent_once(self):
        # Every sample used to repeat the name, TLE and orbital parameters, about 670 bytes each.
        orbit = orbital_engine.orbit_at(DEMO_TLES[0], datetime.now(timezone.utc), 60, 60)
        self.assertEqual(orbit["satellite_id"], DEMO_TLES[0].norad_id)
        self.assertIn("orbital_parameters", orbit)
        self.assertEqual(len(orbit["positions"]), 61)
        self.assertEqual(set(orbit["positions"][0]), {
            "timestamp", "latitude", "longitude", "altitude_km", "velocity_km_s", "ecef_km", "ground_ecef_km"})
        json.dumps(orbit, allow_nan=False)


if __name__ == "__main__":
    unittest.main()
