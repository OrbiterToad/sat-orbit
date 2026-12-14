import asyncio
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from app.services import horizons_service

VECTORS = """$$SOE
2461000.5, A.D. 2025-Dec-01 00:00:00.0000, 1.0, 2.0, 3.0, 0.1, 0.2, 0.3,
$$EOE"""


class CoverageClampTest(unittest.TestCase):
    def test_window_overrunning_both_ends_is_clamped_twice(self):
        """ESCAPADE-Gold: the window starts before launch and ends after the ephemeris."""
        calls = []

        async def fake_request(params):
            calls.append((params["START_TIME"], params["STOP_TIME"]))
            if params["START_TIME"] < "'2025-11-13 21:40'":
                raise horizons_service.NoEphemeris('No ephemeris for target "ESCAPADE-Gold (spacecraft)" prior to A.D. 2025-NOV-13 21:30:00.1827 TDB')
            if params["STOP_TIME"] > "'2027-09-10 00:21'":
                raise horizons_service.NoEphemeris('No ephemeris for target "ESCAPADE-Gold (spacecraft)" after A.D. 2027-SEP-10 00:31:09.1825 TDB')
            return VECTORS

        start = datetime(2025, 8, 1, tzinfo=timezone.utc)
        stop = datetime(2028, 5, 1, tzinfo=timezone.utc)
        with patch.object(horizons_service, "_request", fake_request):
            samples = asyncio.run(horizons_service._clamped_samples("-10", "500@10", start, stop, "1 d", "ECLIPTIC"))
        self.assertEqual(len(samples), 1)
        self.assertEqual(calls[-1], ("'2025-11-13 21:40'", "'2027-09-10 00:21'"))

    def test_error_without_coverage_limit_is_raised(self):
        async def fake_request(_params):
            raise horizons_service.NoEphemeris("Unknown target")

        now = datetime(2026, 1, 1, tzinfo=timezone.utc)
        with patch.object(horizons_service, "_request", fake_request):
            with self.assertRaises(horizons_service.NoEphemeris):
                asyncio.run(horizons_service._clamped_samples("-1", "500@10", now, now, "1 d", "ECLIPTIC"))


if __name__ == "__main__":
    unittest.main()
