"""Pass peaks are refined between coarse samples: one-minute samples alone missed
the top of an ISS pass over Zurich by more than ten degrees (68.5° vs 81.5°)."""

from datetime import datetime, timedelta, timezone

import numpy as np

from app.services.orbital_engine import _look_angles, passes_for_station
from app.services.tle_service import _make_demo_tles

ZURICH = {"latitude": 47.37, "longitude": 8.54, "altitude_m": 408, "min_elevation_deg": 10}
START = datetime(2026, 11, 24, tzinfo=timezone.utc)


def iss():
    return next(tle for tle in _make_demo_tles() if tle.norad_id == 25544)


def brute_force_peak(tle, rise, set_):
    seconds = int((set_ - rise).total_seconds())
    times = [rise + timedelta(seconds=s) for s in range(0, seconds + 1)]
    _, elevations = _look_angles(tle, ZURICH, times)
    best = int(np.argmax(elevations))
    return times[best], float(elevations[best])


def parse(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def test_peak_matches_one_second_scan_for_any_coarse_step():
    tle = iss()
    for step in (60, 180, 300):
        passes = passes_for_station(tle, ZURICH, START, hours=48, step_seconds=step)
        assert passes
        for item in passes:
            if item["ongoing"] or item["already_visible_at_start"]:
                continue
            when, elevation = brute_force_peak(tle, parse(item["rise_time"]) - timedelta(seconds=5), parse(item["set_time"]) + timedelta(seconds=5))
            assert abs(item["max_elevation_deg"] - elevation) <= 0.1
            assert abs((parse(item["peak_time"]) - when).total_seconds()) <= 2


def test_same_pass_reads_the_same_peak_whatever_the_start_second():
    tle = iss()
    peaks = []
    for shift in range(0, 60, 15):
        passes = passes_for_station(tle, ZURICH, START + timedelta(seconds=shift), hours=24)
        peaks.append(max(item["max_elevation_deg"] for item in passes))
    assert max(peaks) - min(peaks) <= 0.1


def test_sky_path_reaches_the_peak():
    passes = passes_for_station(iss(), ZURICH, START, hours=24)
    for item in passes:
        assert max(point["elevation_deg"] for point in item["sky_path"]) == item["max_elevation_deg"]
