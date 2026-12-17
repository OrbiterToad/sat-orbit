"""A craft resting on the Moon is treated as a lander, not as an orbiter."""

from datetime import datetime, timezone

import numpy as np

from app.services import surface_craft


def test_the_moon_has_a_surface():
    assert surface_craft.near_surface("moon", 1737.4 + 10)
    assert not surface_craft.near_surface("moon", 1737.4 + 100)


def test_a_moon_site_stays_put_as_the_moon_turns():
    at = datetime(2026, 12, 17, 12, tzinfo=timezone.utc)
    # Apollo 11: 0.674° N, 23.473° E on the mean radius.
    lat, lon = np.radians(0.674), np.radians(23.473)
    fixed = 1737.4 * np.array([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)])
    rotation = surface_craft.body_to_icrf("moon", at)
    omega = np.array([0.0, 0.0, np.radians(surface_craft.ROTATION["moon"]["rate"]) / 86_400])
    r_icrf = rotation @ fixed
    v_icrf = rotation @ np.cross(omega, fixed)
    site = surface_craft.surface_site("moon", at, r_icrf, v_icrf)
    assert abs(site["latitude_deg"] - 0.674) < 1e-3
    assert abs(site["longitude_deg"] - 23.473) < 1e-3
    assert abs(site["altitude_km"]) < 1e-3
    assert site["ground_speed_km_h"] < 0.01


def test_the_moon_model_matches_its_mean_pole():
    # At J2000 the periodic terms are small: the pole is within ~4° of the mean values.
    ra, dec, _ = surface_craft.moon_orientation(0.0)
    assert abs(ra - 269.9949) < 4
    assert abs(dec - 66.5392) < 2
