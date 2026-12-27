"""Rovers and landers on other planets.

Horizons lists every spacecraft with only a name and a COSPAR launch ID, with no craft type, so the
known rovers and landers are listed here by COSPAR ID. As a safety net, registry discovery also marks
any craft within SURFACE_MARGIN_KM of a planet's surface as a lander (see lagrange_service.discover),
so a new one sits still on its planet before it is added to this list.

Positions on the surface use the IAU WGCCRE 2015 rotation model (constant and linear terms), the same
one the frontend uses to turn the 3D planets, so a craft's marker stays on the right spot of the globe.
"""

import os
from datetime import datetime, timezone
from math import asin, atan2, cos, degrees, radians, sin

import numpy as np

SURFACE_MARGIN_KM = float(os.getenv("SURFACE_MARGIN_KM", "50"))

KNOWN_SURFACE_CRAFT = {
    "1996-068A": "lander",  # Mars Pathfinder (with the Sojourner rover)
    "2003-027A": "rover",  # Spirit (MER-A)
    "2003-032A": "rover",  # Opportunity (MER-B)
    "2007-034A": "lander",  # Phoenix
    "2011-070A": "rover",  # Curiosity (MSL)
    "2018-042A": "lander",  # InSight
    "2020-052A": "rover",  # Perseverance (Mars 2020)
}

# Mean radius (km), north pole right ascension and declination (ICRF, degrees, plus an optional drift per
# Julian century), and prime meridian W = w0 + rate · days since J2000 (degrees), in TDB like Horizons.
# Mars uses the IAU 2009 model: the 2015 one needs its large slow periodic terms (0.4° to 1.6°) to be right.
ROTATION = {
    "mercury": {"radius_km": 2439.4, "pole": (281.0103, 61.4155), "w0": 329.5988, "rate": 6.1385108},
    "venus": {"radius_km": 6051.8, "pole": (272.76, 67.16), "w0": 160.2, "rate": -1.4813688},
    "mars": {"radius_km": 3389.5, "pole": (317.68143, 52.88650), "pole_rate": (-0.1061, -0.0609), "w0": 176.630, "rate": 350.89198226},
    "jupiter": {"radius_km": 69911.0, "pole": (268.056595, 64.495303), "w0": 284.95, "rate": 870.536},
    "saturn": {"radius_km": 58232.0, "pole": (40.589, 83.537), "w0": 38.9, "rate": 810.7939024},
    "uranus": {"radius_km": 25362.0, "pole": (257.311, -15.175), "w0": 203.81, "rate": -501.1600928},
    "neptune": {"radius_km": 24622.0, "pole": (299.36, 43.46), "w0": 249.978, "rate": 541.1397757},
    "pluto": {"radius_km": 1188.3, "pole": (132.993, -6.163), "w0": 302.695, "rate": 56.3625225},
    "titan": {"radius_km": 2574.73, "pole": (39.4827, 83.4279), "w0": 186.5855, "rate": 22.5769768},
    # The Moon's pole and prime meridian wobble by several degrees, so it uses the full IAU 2015 model
    # (moon_orientation below, the same terms as the frontend's moonOrientation in far/planetBodies.ts).
    "moon": {"radius_km": 1737.4, "pole": (269.9949, 66.5392), "w0": 38.3213, "rate": 13.17635815},
}


def moon_orientation(days: float) -> tuple[float, float, float]:
    """The Moon's IAU 2015 pole right ascension, declination and prime meridian (degrees), `days` after J2000."""
    T = days / 36_525
    E = [0, 125.045 - 0.0529921 * days, 250.089 - 0.1059842 * days, 260.008 + 13.0120009 * days,
         176.625 + 13.3407154 * days, 357.529 + 0.9856003 * days, 311.589 + 26.4057084 * days,
         134.963 + 13.064993 * days, 276.617 + 0.3287146 * days, 34.226 + 1.7484877 * days,
         15.134 - 0.1589763 * days, 119.743 + 0.0036096 * days, 239.961 + 0.1643573 * days, 25.053 + 12.9590088 * days]
    s = [sin(radians(value)) for value in E]
    c = [cos(radians(value)) for value in E]
    ra = (269.9949 + 0.0031 * T - 3.8787 * s[1] - 0.1204 * s[2] + 0.07 * s[3] - 0.0172 * s[4]
          + 0.0072 * s[6] - 0.0052 * s[10] + 0.0043 * s[13])
    dec = (66.5392 + 0.013 * T + 1.5419 * c[1] + 0.0239 * c[2] - 0.0278 * c[3] + 0.0068 * c[4]
           - 0.0029 * c[6] + 0.0009 * c[7] + 0.0008 * c[10] - 0.0009 * c[13])
    w = (38.3213 + 13.17635815 * days - 1.4e-12 * days * days + 3.561 * s[1] + 0.1208 * s[2] - 0.0642 * s[3]
         + 0.0158 * s[4] + 0.0252 * s[5] - 0.0066 * s[6] - 0.0047 * s[7] - 0.0046 * s[8]
         + 0.0028 * s[9] + 0.0052 * s[10] + 0.004 * s[11] + 0.0019 * s[12] - 0.0044 * s[13])
    return ra, dec, w
J2000 = datetime(2000, 1, 1, 12, tzinfo=timezone.utc)
# TDB runs ahead of UTC by 69.184 s (32.184 s plus 37 leap seconds, unchanged since 2017). At Jupiter's spin
# that is 0.7° of rotation, so it matters.
TDB_MINUS_UTC_SECONDS = 69.184


def known_kind(entry: dict) -> str | None:
    return KNOWN_SURFACE_CRAFT.get(entry.get("cospar_id") or "")


def surface_kind(entry: dict) -> str | None:
    """"rover" or "lander" for a craft on a planet's surface, else None."""
    if not str(entry.get("classification", "")).startswith("planet-orbiter:"):
        return None
    return known_kind(entry) or entry.get("surface")


def near_surface(planet_key: str, distance_from_centre_km: float) -> bool:
    body = ROTATION.get(planet_key)
    return bool(body) and distance_from_centre_km <= body["radius_km"] + SURFACE_MARGIN_KM


def _rz(angle: float) -> np.ndarray:
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[c, -s, 0.0], [s, c, 0.0], [0.0, 0.0, 1.0]])


def _rx(angle: float) -> np.ndarray:
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[1.0, 0.0, 0.0], [0.0, c, -s], [0.0, s, c]])


def body_to_icrf(planet_key: str, at: datetime) -> np.ndarray:
    """Rotation from planet body-fixed axes to ICRF: Rz(α + 90°) · Rx(90° − δ) · Rz(W)."""
    body = ROTATION[planet_key]
    days = ((at - J2000).total_seconds() + TDB_MINUS_UTC_SECONDS) / 86_400
    centuries = days / 36_525
    if planet_key == "moon":
        ra, dec, w = moon_orientation(days)
    else:
        ra_rate, dec_rate = body.get("pole_rate", (0.0, 0.0))
        ra, dec = body["pole"][0] + ra_rate * centuries, body["pole"][1] + dec_rate * centuries
        w = body["w0"] + body["rate"] * days
    return _rz(radians(ra + 90)) @ _rx(radians(90 - dec)) @ _rz(radians(w % 360))


def surface_site(planet_key: str, at: datetime, r_icrf: np.ndarray, v_icrf: np.ndarray) -> dict:
    """Planetocentric latitude and east longitude, height above the mean radius and speed over the ground."""
    body = ROTATION[planet_key]
    rotation = body_to_icrf(planet_key, at)
    r = rotation.T @ r_icrf
    omega = np.array([0.0, 0.0, radians(body["rate"]) / 86_400])
    v = rotation.T @ v_icrf - np.cross(omega, r)
    radius = float(np.linalg.norm(r))
    return {
        "latitude_deg": round(degrees(asin(r[2] / radius)), 4),
        "longitude_deg": round(degrees(atan2(r[1], r[0])) % 360, 4),
        "radius_km": round(radius, 3),
        "altitude_km": round(radius - body["radius_km"], 3),
        "body_fixed_km": [round(float(value), 4) for value in r],
        "ground_speed_km_h": round(float(np.linalg.norm(v)) * 3600, 3),
    }
