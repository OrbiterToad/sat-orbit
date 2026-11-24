from datetime import datetime, timedelta, timezone

import astropy.units as u
from astropy.coordinates import TEME, ITRS, CartesianRepresentation
from astropy.time import Time
from astropy.utils import iers
from sgp4.api import Satrec, jday

iers.conf.auto_download = False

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
    return {"satellite_id": 25544, "name": tle.name, "timestamp": at.isoformat().replace("+00:00", "Z"), "latitude": round(geodetic.lat.deg, 5), "longitude": round(geodetic.lon.deg, 5), "altitude_km": round(geodetic.height.to_value(u.km), 2), "velocity_km_s": round(sum(x*x for x in v) ** 0.5, 4), "ecef_km": [round(x.to_value(u.km), 3) for x in itrs.cartesian.xyz], "tle_epoch": tle.epoch.isoformat().replace("+00:00", "Z"), "tle_age_hours": tle.age_hours, "source": "CelesTrak GP data; SGP4 prediction"}

def orbit_at(tle, start: datetime, minutes: int, step_seconds: int) -> list[dict]:
    return [position_at(tle, start + timedelta(seconds=offset)) for offset in range(0, minutes * 60 + 1, step_seconds)]
