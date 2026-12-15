"""Rovers and landers sit still on their planet instead of being treated as orbiters (Spirit had an orbit track)."""

from datetime import datetime, timezone
from math import cos, radians, sin

import numpy as np

from app.services import surface_craft


def test_known_rovers_and_landers_are_marked():
    spirit = {"cospar_id": "2003-027A", "classification": "planet-orbiter:mars"}
    insight = {"cospar_id": "2018-042A", "classification": "planet-orbiter:mars"}
    mro = {"cospar_id": "2005-029A", "classification": "planet-orbiter:mars"}
    assert surface_craft.surface_kind(spirit) == "rover"
    assert surface_craft.surface_kind(insight) == "lander"
    assert surface_craft.surface_kind(mro) is None


def test_safety_net_flag_and_margin():
    unknown = {"cospar_id": "2099-001A", "classification": "planet-orbiter:mars", "surface": "lander"}
    assert surface_craft.surface_kind(unknown) == "lander"
    assert surface_craft.near_surface("mars", 3389.5 + 10)
    assert not surface_craft.near_surface("mars", 3389.5 + 300)  # a low orbiter, MRO is ~250-320 km up


def test_fixed_site_has_zero_ground_speed_and_round_trips():
    at = datetime(2026, 12, 15, 10, tzinfo=timezone.utc)
    lat, lon = radians(-14.57), radians(175.47)
    site = 3396.0 * np.array([cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)])
    rotation = surface_craft.body_to_icrf("mars", at)
    omega = np.array([0.0, 0.0, radians(surface_craft.ROTATION["mars"]["rate"]) / 86_400])
    result = surface_craft.surface_site("mars", at, rotation @ site, rotation @ np.cross(omega, site))
    assert abs(result["latitude_deg"] + 14.57) < 1e-3
    assert abs(result["longitude_deg"] - 175.47) < 1e-3
    assert result["ground_speed_km_h"] < 1e-3


def test_mars_pole_and_prime_meridian_match_horizons():
    """Live check 2026-12-15: Horizons' Spirit site came out 1.6° too far east with the 2015 constant terms and
    UTC days. With IAU 2009 Mars and TDB days it lands on the published landing site, 175.4785° E."""
    from math import asin, atan2, degrees

    at = datetime(2000, 1, 1, 12, tzinfo=timezone.utc)
    z = surface_craft.body_to_icrf("mars", at)[:, 2]
    assert abs(degrees(asin(z[2])) - 52.8865) < 0.01
    assert abs(degrees(atan2(z[1], z[0])) % 360 - 317.68143) < 0.01
    assert surface_craft.TDB_MINUS_UTC_SECONDS == 69.184
