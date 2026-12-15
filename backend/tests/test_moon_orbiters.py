import numpy as np

from app.services import deep_space_service


def test_lunar_orbiter_is_found_at_the_moon():
    moon = np.array([380_000.0, 50_000.0, 0.0])
    planets = {"moon": moon, "mars": np.array([2.0e8, 0.0, 0.0])}
    found = deep_space_service.planet_distance(moon + np.array([1_837.0, 0.0, 0.0]), planets)
    assert found is not None and found[0] == "moon" and abs(found[1] - 1_837.0) < 1


def test_near_earth_satellite_is_not_at_the_moon():
    planets = {"moon": np.array([380_000.0, 50_000.0, 0.0])}
    assert deep_space_service.planet_distance(np.array([42_164.0, 0.0, 0.0]), planets) is None


def test_moon_has_no_sun_orbit_line_or_flybys():
    moon = deep_space_service.PLANET_BY_KEY["moon"]
    assert moon["id"] == "301" and moon["orbit"] is False and moon["flybys"] is False
