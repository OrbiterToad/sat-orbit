import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from app.services import gibs_service, orbital_engine, usage_counts
from app.services.tle_service import DEMO_TLES

ISS = DEMO_TLES[0]
UTC = timezone.utc


class TimeLimitTests(unittest.TestCase):
    def test_no_position_before_launch(self):
        # 1950 used to return a plausible ISS position from before it existed.
        with self.assertRaisesRegex(ValueError, "launched"):
            orbital_engine.position_at(ISS, datetime(1950, 1, 1, tzinfo=UTC))

    def test_far_future_orbit_is_refused_not_a_server_error(self):
        # Year 9999 plus three days overflowed the date type (500 Internal Server Error).
        with self.assertRaisesRegex(ValueError, "2100"):
            orbital_engine.orbit_at(ISS, datetime(9999, 12, 31, 23, tzinfo=UTC), 4320, 60)

    def test_sgp4_failure_is_explained(self):
        with self.assertRaises(ValueError) as caught:
            orbital_engine.position_at(ISS, datetime(2099, 1, 1, tzinfo=UTC))
        self.assertNotIn("error code", str(caught.exception))
        self.assertIn("re-entered", str(caught.exception))


class UsageCapTests(unittest.TestCase):
    def test_counts_stop_at_the_minute_cap(self):
        counts = usage_counts.UsageCounts()
        with patch.object(usage_counts, "counts", counts), patch.object(usage_counts, "MINUTE_CAP", 3), \
                patch.object(usage_counts, "_minute", [None, {}]), patch.object(counts, "save_local"):
            for _ in range(10):
                self.assertTrue(usage_counts.record("visit", 600.0))
            self.assertEqual(3, counts.summary(1)["visits"])
            usage_counts.record("visit", 660.0)
            self.assertEqual(4, counts.summary(1)["visits"])


class GibsPreviewTests(unittest.TestCase):
    def test_preview_is_requested_in_a_2_to_1_projection(self):
        self.assertIn("/epsg4326/", gibs_service.WMS_BASE)


if __name__ == "__main__":
    unittest.main()
