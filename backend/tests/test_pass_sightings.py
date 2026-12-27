"""Each pass says whether it can be seen: a dark sky and the satellite still in sunlight."""

from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from app.services import orbital_engine
from app.services.orbital_engine import _sightings, _sun_directions
from app.services.tle_service import _make_demo_tles

ZURICH = {"latitude": 47.37, "longitude": 8.54, "altitude_m": 408, "min_elevation_deg": 10}


def sun_elevation(when):
    lat, lon = np.radians([ZURICH["latitude"], ZURICH["longitude"]])
    zenith = [np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)]
    return float(np.degrees(np.arcsin(_sun_directions([when])[0] @ zenith)))


def test_sun_position_against_almanac():
    # Zurich, 21 June 2026: solar noon is near 11:28 UTC, with the Sun 66.1 degrees up.
    assert sun_elevation(datetime(2026, 6, 21, 11, 28, tzinfo=timezone.utc)) == pytest.approx(66.07, abs=0.1)
    # Sunset in Zurich on 27 December 2026 is at 15:42 UTC, when the Sun's centre is 0.83 degrees down.
    assert sun_elevation(datetime(2026, 12, 27, 15, 42, tzinfo=timezone.utc)) == pytest.approx(-0.83, abs=0.3)


@pytest.mark.parametrize(("hour", "height_km", "expected"), [
    (11, 420, "daylight"),   # noon: the sky is bright
    (23, 420, "shadow"),     # winter midnight: a low satellite is in Earth's shadow
    (17, 420, "visible"),    # after dusk: dark below, still sunlit up there
    (23, 35786, "visible"),  # far above the shadow for a northern winter sky
])
def test_sight_of_a_satellite_overhead(monkeypatch, hour, height_km, expected):
    lat, lon = np.radians([ZURICH["latitude"], ZURICH["longitude"]])
    zenith = np.array([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)])

    class Fixed:
        def __init__(self, count):
            self.cartesian = self
            self.xyz = self
            self.count = count

        def to_value(self, _unit):
            return np.repeat((zenith * (6371 + height_km))[:, np.newaxis], self.count, axis=1)

    monkeypatch.setattr(orbital_engine, "_earth_fixed_positions", lambda _tle, times: (Fixed(len(times)), None))
    start = datetime(2026, 12, 27, hour, tzinfo=timezone.utc)
    sight, = _sightings(None, ZURICH, [(start, start + timedelta(minutes=5))])
    assert sight["sight"] == expected
    assert (sight["visible_from"] is not None) == (expected == "visible")


def test_every_pass_has_a_sight():
    tle = next(item for item in _make_demo_tles() if item.norad_id == 25544)
    passes = orbital_engine.passes_for_station(tle, ZURICH, datetime(2026, 11, 24, tzinfo=timezone.utc), hours=48)
    assert {item["sight"] for item in passes} <= {"visible", "daylight", "shadow"}
    for item in passes:
        if item["sight"] == "visible":
            assert item["rise_time"] <= item["visible_from"] <= item["visible_until"] <= item["set_time"]
