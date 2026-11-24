from datetime import datetime, timedelta, timezone

import astropy.units as u
from astropy.coordinates import TEME, ITRS, CartesianRepresentation, EarthLocation
from astropy.time import Time
from astropy.utils import iers
from sgp4.api import Satrec, jday

iers.conf.auto_download = False

def orbital_parameters(tle) -> dict:
    """Derive useful osculating-scale estimates from the TLE mean motion."""
    inclination = float(tle.line2[8:16])
    eccentricity = float(f"0.{tle.line2[26:33].strip()}")
    mean_motion_rev_day = float(tle.line2[52:63])
    mean_motion_rad_s = mean_motion_rev_day * 2 * 3.141592653589793 / 86400
    semi_major_axis_km = (398600.4418 / mean_motion_rad_s**2) ** (1 / 3)
    earth_radius_km = 6378.137
    return {
        "inclination_deg": round(inclination, 4),
        "orbital_period_minutes": round(1440 / mean_motion_rev_day, 2),
        "apogee_altitude_km": round(semi_major_axis_km * (1 + eccentricity) - earth_radius_km, 1),
        "perigee_altitude_km": round(semi_major_axis_km * (1 - eccentricity) - earth_radius_km, 1),
    }

def position_at(tle, at: datetime) -> dict:
    if at.tzinfo is None:
        at = at.replace(tzinfo=timezone.utc)
    at = at.astimezone(timezone.utc)
    satellite = Satrec.twoline2rv(tle.line1, tle.line2)
    jd, fr = jday(at.year, at.month, at.day, at.hour, at.minute, at.second + at.microsecond / 1e6)
    error, r, v = satellite.sgp4(jd, fr)
    if error:
        raise ValueError(f"SGP4 propagation failed with error code {error}.")
    obstime = Time(at)
    teme = TEME(CartesianRepresentation(*(component * u.km for component in r)), obstime=obstime)
    itrs = teme.transform_to(ITRS(obstime=obstime))
    geodetic = itrs.earth_location
    ground = EarthLocation.from_geodetic(geodetic.lon, geodetic.lat, 10 * u.km)
    return {"satellite_id": tle.norad_id, "name": tle.name.strip(), "timestamp": at.isoformat().replace("+00:00", "Z"), "latitude": round(geodetic.lat.deg, 5), "longitude": round(geodetic.lon.deg, 5), "altitude_km": round(geodetic.height.to_value(u.km), 2), "velocity_km_s": round(sum(x*x for x in v) ** 0.5, 4), "ecef_km": [round(x.to_value(u.km), 3) for x in itrs.cartesian.xyz], "ground_ecef_km": [round(x.to_value(u.km), 3) for x in ground.geocentric], "tle_epoch": tle.epoch.isoformat().replace("+00:00", "Z"), "tle_age_hours": tle.age_hours, "orbital_parameters": orbital_parameters(tle), "source": "CelesTrak GP data; SGP4 prediction"}

def orbit_at(tle, start: datetime, minutes: int, step_seconds: int) -> list[dict]:
    return [position_at(tle, start + timedelta(seconds=offset)) for offset in range(0, minutes * 60 + 1, step_seconds)]
