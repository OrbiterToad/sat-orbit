from datetime import datetime, timedelta, timezone
from math import cos, pi, radians, sin

import astropy.units as u
import numpy as np
from astropy.coordinates import TEME, ITRS, CartesianRepresentation, EarthLocation
from astropy.time import Time
from astropy.utils import iers
from sgp4.api import Satrec, jday

from app.services.orbit_classification import (
    is_sun_synchronous, local_time_of_ascending_node_hours, mean_elements, nodal_precession_deg_per_day,
)

iers.conf.auto_download = False

# The first satellite launched on 4 October 1957; SGP4 elements say nothing useful a century ahead either.
FIRST_LAUNCH = datetime(1957, 10, 4, tzinfo=timezone.utc)
LATEST_TIME = datetime(2100, 1, 1, tzinfo=timezone.utc)
SGP4_FAILURE = ("These orbital elements can't place the satellite at this time: it may have re-entered, "
                "or the time is too far from when the elements were measured.")


def check_time(tle, start: datetime, end: datetime | None = None) -> None:
    """Refuse times before the satellite's launch year or after 2100, instead of inventing a position."""
    end = end or start
    launch_year = int(tle.cospar_id[:4]) if getattr(tle, "cospar_id", None) else None
    earliest = max(FIRST_LAUNCH, datetime(launch_year, 1, 1, tzinfo=timezone.utc)) if launch_year else FIRST_LAUNCH
    if start < earliest:
        raise ValueError(f"No position before {earliest.year}: the satellite hadn't been launched yet.")
    if end >= LATEST_TIME:
        raise ValueError("Positions are only predicted up to the year 2100.")

def orbital_parameters(tle) -> dict:
    """Derive useful osculating-scale estimates from the TLE mean motion."""
    inclination, raan, eccentricity, mean_motion_rev_day = mean_elements(tle.line2)
    precession = nodal_precession_deg_per_day(inclination, eccentricity, mean_motion_rev_day)
    ltan = local_time_of_ascending_node_hours(raan, tle.epoch) if is_sun_synchronous(precession) else None
    mean_motion_rad_s = mean_motion_rev_day * 2 * pi / 86400
    semi_major_axis_km = (398600.4418 / mean_motion_rad_s**2) ** (1 / 3)
    earth_radius_km = 6378.137
    return {
        "inclination_deg": round(inclination, 4),
        "eccentricity": eccentricity,
        "orbital_period_minutes": round(1440 / mean_motion_rev_day, 2),
        "apogee_altitude_km": round(semi_major_axis_km * (1 + eccentricity) - earth_radius_km, 1),
        "perigee_altitude_km": round(semi_major_axis_km * (1 - eccentricity) - earth_radius_km, 1),
        "raan_deg": round(raan, 4),
        "nodal_precession_deg_per_day": round(precession, 4),
        # Mean local solar time of the ascending node at TLE epoch; only for sun-synchronous orbits.
        "ltan_hours": round(ltan, 3) if ltan is not None else None,
    }

def orbit_summary(tle) -> dict:
    """Period and altitude range for a catalogue row's third line; empty if the TLE can't be read."""
    try:
        params = orbital_parameters(tle)
    except (ValueError, ZeroDivisionError):
        return {}
    return {
        "inclination_deg": round(params["inclination_deg"], 1),
        "period_minutes": params["orbital_period_minutes"],
        "perigee_km": round(params["perigee_altitude_km"]),
        "apogee_km": round(params["apogee_altitude_km"]),
    }

def _position_metadata(tle) -> dict:
    return {
        "satellite_id": tle.norad_id,
        "name": tle.name.strip(),
        "category": tle.category,
        "orbit_tags": tle.orbit_tags,
        "tle_epoch": tle.epoch.isoformat().replace("+00:00", "Z"),
        "tle_age_hours": tle.age_hours,
        "tle_stale": tle.is_stale,
        "is_demo": tle.is_demo,
        "orbital_parameters": orbital_parameters(tle),
        "source": "SatNOGS sample TLE; SGP4 prediction" if tle.is_demo else "CelesTrak GP data; SGP4 prediction",
    }


def _position_sample(at, lat, lon, altitude, velocity, ecef, ground) -> dict:
    return {
        "timestamp": at.isoformat().replace("+00:00", "Z"),
        "latitude": round(lat, 5),
        "longitude": round(lon, 5),
        "altitude_km": round(altitude, 2),
        "velocity_km_s": round(sum(component * component for component in velocity) ** 0.5, 4),
        "ecef_km": [round(component, 3) for component in ecef],
        "ground_ecef_km": [round(component, 3) for component in ground],
    }


def position_at(tle, at: datetime, satellite=None) -> dict:
    if at.tzinfo is None:
        at = at.replace(tzinfo=timezone.utc)
    at = at.astimezone(timezone.utc)
    check_time(tle, at)
    satellite = satellite or Satrec.twoline2rv(tle.line1, tle.line2)
    jd, fr = jday(at.year, at.month, at.day, at.hour, at.minute, at.second + at.microsecond / 1e6)
    error, r, v = satellite.sgp4(jd, fr)
    if error:
        raise ValueError(SGP4_FAILURE)
    obstime = Time(at)
    teme = TEME(CartesianRepresentation(*(component * u.km for component in r)), obstime=obstime)
    itrs = teme.transform_to(ITRS(obstime=obstime))
    geodetic = itrs.earth_location
    ground = EarthLocation.from_geodetic(geodetic.lon, geodetic.lat, 10 * u.km)
    sample = _position_sample(
        at, geodetic.lat.deg, geodetic.lon.deg, geodetic.height.to_value(u.km), v,
        itrs.cartesian.xyz.to_value(u.km), [component.to_value(u.km) for component in ground.geocentric],
    )
    return {**_position_metadata(tle), **sample}


def _earth_fixed_positions(tle, times):
    satellite = Satrec.twoline2rv(tle.line1, tle.line2)
    julian_dates = [jday(at.year, at.month, at.day, at.hour, at.minute, at.second + at.microsecond / 1e6) for at in times]
    days, fractions = np.asarray(julian_dates).T.copy()
    errors, positions, velocities = satellite.sgp4_array(days, fractions)
    failed = np.flatnonzero(errors)
    if failed.size:
        raise ValueError(SGP4_FAILURE)
    obstimes = Time(times)
    teme = TEME(CartesianRepresentation(positions.T * u.km), obstime=obstimes)
    return teme.transform_to(ITRS(obstime=obstimes)), velocities


def orbit_at(tle, start: datetime, minutes: int, step_seconds: int) -> dict:
    """The satellite's details once, plus `positions`: one sample per step with only what changes along the path."""
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    start = start.astimezone(timezone.utc)
    check_time(tle, start, start + timedelta(minutes=minutes) if start < LATEST_TIME else start)
    times = [start + timedelta(seconds=offset) for offset in range(0, minutes * 60 + 1, step_seconds)]
    metadata = _position_metadata(tle)
    if not times:
        return {**metadata, "positions": []}
    itrs, velocities = _earth_fixed_positions(tle, times)
    geodetic = itrs.earth_location
    ground = EarthLocation.from_geodetic(geodetic.lon, geodetic.lat, 10 * u.km)
    samples = zip(
        times, geodetic.lat.deg, geodetic.lon.deg, geodetic.height.to_value(u.km), velocities,
        itrs.cartesian.xyz.to_value(u.km).T, np.column_stack([component.to_value(u.km) for component in ground.geocentric]),
    )
    return {**metadata, "positions": [_position_sample(*sample) for sample in samples]}

def catalogue_positions(tles, times: list[datetime]) -> dict:
    """Earth-fixed positions of many satellites at a few moments, for drawing the catalogue as dots.

    Returns the ids that propagated cleanly at every moment and, per moment, their positions as one flat
    [x0, y0, z0, x1, ...] list in km (0.1 km precision keeps the payload small).
    """
    from sgp4.api import SatrecArray

    times = [(at.replace(tzinfo=timezone.utc) if at.tzinfo is None else at.astimezone(timezone.utc)) for at in times]
    satellites, ids = [], []
    for tle in tles:
        try:
            satellites.append(Satrec.twoline2rv(tle.line1, tle.line2))
            ids.append(tle.norad_id)
        except (ValueError, IndexError):
            continue
    if not satellites:
        return {"times": [at.isoformat().replace("+00:00", "Z") for at in times], "ids": [], "ecef_km": [[] for _ in times]}
    julian_dates = [jday(at.year, at.month, at.day, at.hour, at.minute, at.second + at.microsecond / 1e6) for at in times]
    days, fractions = np.asarray(julian_dates).T.copy()
    errors, positions, _ = SatrecArray(satellites).sgp4(days, fractions)  # shapes (sats, times[, 3])
    ok = ~errors.any(axis=1) & np.isfinite(positions).all(axis=(1, 2))
    positions = positions[ok]
    kept_ids = [norad for norad, keep in zip(ids, ok) if keep]
    obstimes = Time(times)
    # Broadcast every satellite against every moment: (sats, times).
    teme = TEME(CartesianRepresentation(np.moveaxis(positions, 2, 0) * u.km), obstime=obstimes[np.newaxis, :])
    ecef = teme.transform_to(ITRS(obstime=obstimes[np.newaxis, :])).cartesian.xyz.to_value(u.km)  # (3, sats, times)
    return {
        "times": [at.isoformat().replace("+00:00", "Z") for at in times],
        "ids": kept_ids,
        "ecef_km": [np.round(ecef[:, :, index].T.reshape(-1), 1).tolist() for index in range(len(times))],
    }


MAX_SKY_PATH_POINTS = 90

def _look_angles(tle, station: dict, times) -> tuple[np.ndarray, np.ndarray]:
    """Azimuth and elevation in degrees of the satellite seen from the station at each time."""
    observer = EarthLocation.from_geodetic(station["longitude"] * u.deg, station["latitude"] * u.deg, station["altitude_m"] * u.m)
    itrs, _ = _earth_fixed_positions(tle, times)
    ecef = np.atleast_2d(itrs.cartesian.xyz.to_value(u.km).T)
    ox, oy, oz = (component.to_value(u.km) for component in observer.geocentric)
    dx, dy, dz = ecef[:, 0] - ox, ecef[:, 1] - oy, ecef[:, 2] - oz
    lat, lon = radians(station["latitude"]), radians(station["longitude"])
    east = -sin(lon) * dx + cos(lon) * dy
    north = -sin(lat) * cos(lon) * dx - sin(lat) * sin(lon) * dy + cos(lat) * dz
    up = cos(lat) * cos(lon) * dx + cos(lat) * sin(lon) * dy + sin(lat) * dz
    azimuths = (np.degrees(np.arctan2(east, north)) + 360) % 360
    elevations = np.degrees(np.arctan2(up, np.hypot(east, north)))
    return azimuths, elevations

EARTH_RADIUS_KM = 6371.0
SUN_RADIUS_DEG = 0.2666
# With the Sun this far below the horizon (civil twilight) the sky is dark enough for bright satellites.
DARK_SKY_SUN_ELEVATION_DEG = -6
SIGHT_STEP_SECONDS = 10
MAX_SIGHT_SAMPLES = 400

def _sun_directions(times) -> np.ndarray:
    """Earth-fixed unit vectors to the Sun, good to about 0.01 degrees (Astronomical Almanac low-precision formula)."""
    days = np.array([(time - datetime(2000, 1, 1, 12, tzinfo=timezone.utc)).total_seconds() / 86400 for time in times])
    anomaly = np.radians(357.528 + 0.9856003 * days)
    longitude = np.radians(280.460 + 0.9856474 * days + 1.915 * np.sin(anomaly) + 0.020 * np.sin(2 * anomaly))
    tilt = np.radians(23.439 - 0.0000004 * days)
    right_ascension = np.arctan2(np.cos(tilt) * np.sin(longitude), np.cos(longitude))
    declination = np.arcsin(np.sin(tilt) * np.sin(longitude))
    hour = right_ascension - np.radians(280.46061837 + 360.98564736629 * days)
    return np.stack([np.cos(declination) * np.cos(hour), np.cos(declination) * np.sin(hour), np.sin(declination)], axis=1)

def _sightings(tle, station: dict, spans: list[tuple[datetime, datetime]]) -> list[dict]:
    """Whether each pass can be seen: the satellite must be in sunlight while the observer's sky is dark.

    Says nothing about brightness: most satellites are too faint for the eye even then.
    """
    if not spans:
        return []
    grids = []
    for first, last in spans:
        length = (last - first).total_seconds()
        count = min(MAX_SIGHT_SAMPLES, int(length // SIGHT_STEP_SECONDS) + 2)
        grids.append([first + timedelta(seconds=length * index / (count - 1)) for index in range(count)])
    times = [time for grid in grids for time in grid]
    itrs, _ = _earth_fixed_positions(tle, times)
    satellite = np.atleast_2d(itrs.cartesian.xyz.to_value(u.km).T)
    sun = _sun_directions(times)
    along = np.sum(satellite * sun, axis=1)
    off_axis = np.linalg.norm(satellite - along[:, np.newaxis] * sun, axis=1)
    # Earth's full shadow narrows with distance behind it.
    lit = (along > 0) | (off_axis > EARTH_RADIUS_KM + along * np.tan(np.radians(SUN_RADIUS_DEG)))
    lat, lon = radians(station["latitude"]), radians(station["longitude"])
    zenith = np.array([cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)])
    dark = sun @ zenith < sin(radians(DARK_SKY_SUN_ELEVATION_DEG))
    results, index = [], 0
    for grid in grids:
        window = slice(index, index + len(grid))
        index += len(grid)
        seen = np.flatnonzero(lit[window] & dark[window])
        if len(seen):
            results.append({"sight": "visible", "visible_from": _utc_text(grid[seen[0]]), "visible_until": _utc_text(grid[seen[-1]])})
        else:
            results.append({"sight": "shadow" if dark[window].any() else "daylight", "visible_from": None, "visible_until": None})
    return results

def _utc_text(time: datetime) -> str:
    return time.isoformat().replace("+00:00", "Z")

PEAK_REFINE_STEP_SECONDS = 1

def _refine_peaks(tle, station: dict, peaks: list, step_seconds: int, start: datetime, end: datetime) -> list:
    """Find each pass's true highest point near its best coarse sample.

    Coarse samples (one minute by default) can miss the top of a fast LEO pass by
    ten degrees or more. Search one coarse step either side at one-second spacing,
    all passes in one propagation, then fit a parabola through the best three points.
    """
    if not peaks:
        return []
    offsets = np.arange(-step_seconds, step_seconds + PEAK_REFINE_STEP_SECONDS, PEAK_REFINE_STEP_SECONDS)
    grids = []
    for peak in peaks:
        grid = sorted({min(max(peak[0] + timedelta(seconds=int(offset)), start), end) for offset in offsets})
        grids.append(grid)
    azimuths, elevations = _look_angles(tle, station, [time for grid in grids for time in grid])
    refined, index = [], 0
    for peak, grid in zip(peaks, grids):
        el = elevations[index:index + len(grid)]
        az = azimuths[index:index + len(grid)]
        index += len(grid)
        best = int(np.argmax(el))
        when, best_az, best_el = grid[best], float(az[best]), float(el[best])
        if 0 < best < len(grid) - 1:
            left, middle, right = el[best - 1], el[best], el[best + 1]
            curvature = left - 2 * middle + right
            if curvature < 0:
                shift = 0.5 * (left - right) / curvature
                best_el = float(middle - 0.25 * (left - right) * shift)
                when = when + timedelta(seconds=shift * PEAK_REFINE_STEP_SECONDS)
        if best_el < peak[2]:
            refined.append(peak)
        else:
            refined.append((when, best_az, best_el))
    return refined

def passes_for_station(tle, station: dict, start: datetime, hours: int = 24, step_seconds: int = 60) -> list[dict]:
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    start = start.astimezone(timezone.utc)
    check_time(tle, start, start + timedelta(hours=hours) if start < LATEST_TIME else start)
    threshold = station["min_elevation_deg"]
    total_seconds = hours * 3600
    offsets = list(range(0, total_seconds, step_seconds))
    if not offsets or offsets[-1] != total_seconds:
        offsets.append(total_seconds)
    times = [start + timedelta(seconds=offset) for offset in offsets]
    azimuths, elevations = _look_angles(tle, station, times)
    samples = list(zip(times, azimuths.tolist(), elevations.tolist()))

    def crossing(first, second):
        fraction = (threshold - first[2]) / (second[2] - first[2])
        turn = (second[1] - first[1] + 180) % 360 - 180
        when = first[0] + timedelta(seconds=(second[0] - first[0]).total_seconds() * fraction)
        return when, (first[1] + turn * fraction) % 360, threshold

    def sky_point(sample):
        return {"time": sample[0].isoformat().replace("+00:00", "Z"), "azimuth_deg": round(sample[1], 1), "elevation_deg": round(sample[2], 1)}

    def sky_path(points):
        # Keep long passes (for example a GEO satellite that never sets) small.
        if len(points) > MAX_SKY_PATH_POINTS:
            stride = (len(points) - 1) / (MAX_SKY_PATH_POINTS - 1)
            points = [points[round(index * stride)] for index in range(MAX_SKY_PATH_POINTS)]
        return [sky_point(point) for point in points]

    def finish(path, ongoing):
        found.append((rise, peak, list(path), ongoing, already_visible_at_start))

    def as_pass(rise, peak, path, ongoing, already_visible):
        # Put the refined top of the pass into the sky path so the chart reaches it.
        if not any(point[0] == peak[0] for point in path):
            path = sorted([*path, peak], key=lambda point: point[0])
        return {
            "rise_time": rise.isoformat().replace("+00:00", "Z"), "peak_time": peak[0].isoformat().replace("+00:00", "Z"),
            "set_time": None if ongoing else path[-1][0].isoformat().replace("+00:00", "Z"),
            "max_elevation_deg": round(peak[2], 1), "azimuth_at_peak_deg": round(peak[1], 1),
            "rise_azimuth_deg": round(path[0][1], 1), "set_azimuth_deg": None if ongoing else round(path[-1][1], 1),
            "ongoing": ongoing, "already_visible_at_start": already_visible, "sky_path": sky_path(path),
        }

    found = []
    in_pass = samples[0][2] >= threshold
    already_visible_at_start = in_pass
    rise = start if in_pass else None
    peak = samples[0] if in_pass else None
    path = [samples[0]] if in_pass else []
    for previous, current in zip(samples, samples[1:]):
        if not in_pass and previous[2] < threshold <= current[2]:
            in_pass = True
            entry = crossing(previous, current)
            rise = entry[0]
            peak = current
            path = [entry]
        if in_pass and peak and current[2] > peak[2]:
            peak = current
        if in_pass and previous[2] >= threshold > current[2]:
            path.append(crossing(previous, current))
            finish(path, False)
            in_pass = False
            already_visible_at_start = False
            rise = None
            peak = None
            path = []
        elif in_pass:
            path.append(current)
    if in_pass and rise and peak:
        finish(path, True)
    peaks = _refine_peaks(tle, station, [entry[1] for entry in found], step_seconds, start, times[-1])
    sightings = _sightings(tle, station, [(rise, path[-1][0]) for rise, _, path, *_ in found])
    return [{**as_pass(rise, peak, *rest), **sight} for (rise, _, *rest), peak, sight in zip(found, peaks, sightings)]
