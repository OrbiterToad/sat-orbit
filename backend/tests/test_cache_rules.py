import unittest

from app.cache_headers import cache_control_for


class CacheRuleTests(unittest.TestCase):
    def test_far_spacecraft_with_negative_ids_are_cached(self):
        # Horizons spacecraft IDs are negative; these routes used to get no Cache-Control at all.
        for path in (
            "/api/lagrange/spacecraft/-170",
            "/api/lagrange/spacecraft/-170/trajectory",
            "/api/deep-space/spacecraft/-31",
            "/api/deep-space/spacecraft/-159/flybys",
            "/api/deep-space/spacecraft/-74/local-trajectory",
            "/api/far/spacecraft/-31/mission-summary",
            "/api/far/spacecraft/-31/images",
        ):
            with self.subTest(path=path):
                self.assertIsNotNone(cache_control_for(path, has_at=True))

    def test_bulk_positions_are_cached_briefly(self):
        self.assertEqual(cache_control_for("/api/satellites/positions", has_at=False), "public, max-age=60")
        self.assertEqual(cache_control_for("/api/satellites/positions", has_at=True), "public, max-age=300")


if __name__ == "__main__":
    unittest.main()
