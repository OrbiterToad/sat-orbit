"""Deep-space spacecraft and planets from JPL Horizons, in heliocentric ecliptic J2000 coordinates.

Nothing is propagated here: positions are Horizons samples and the backend only derives
distances, light time, speeds and, for planet orbiters, orbital elements around the planet.
"""

import os
from datetime import datetime, timedelta, timezone
from math import acos, cos, degrees, pi, radians, sin, sqrt

import numpy as np

from app.services import horizons_service, surface_craft
from app.services.interpolation import hermite

AU_KM = 149_597_870.7
LIGHT_KM_S = 299_792.458
OBLIQUITY = radians(23.43928)  # of the ecliptic at J2000
WINDOW_DAYS = int(os.getenv("DEEP_SPACE_WINDOW_DAYS", "365"))
PLANET_CACHE_TTL_SECONDS = int(os.getenv("PLANET_CACHE_TTL_SECONDS", str(30 * 86400)))
MARS_SOL_SECONDS = 88_775.244
AO_PERIOD_TOLERANCE_SECONDS = float(os.getenv("AO_PERIOD_TOLERANCE_SECONDS", "600"))
AO_MAX_ECCENTRICITY = float(os.getenv("AO_MAX_ECCENTRICITY", "0.01"))
AO_MAX_INCLINATION_DEG = float(os.getenv("AO_MAX_INCLINATION_DEG", "1"))

# Heliocentric markers use system barycentres for Jupiter to Neptune (within ~300 km of the planet's
# centre); planet-centred orbit queries use the planet body. Pluto uses its body centre: the Pluto–Charon
# barycentre lies ~2,100 km from Pluto, outside the planet, which the 3D globe would show. Spheres of influence (km) and GM (km³/s²) are standard values.
# The Moon is listed like a planet so lunar orbiters reuse the planet-centred paths; it has no orbit line around
# the Sun (orbit: False), since the frontend draws its orbit around Earth instead, and no flyby passes of its own
# (flybys: False), since any pass near the Moon is already inside Earth's flyby window.
PLANETS = [
    {"key": "mercury", "name": "Mercury", "id": "199", "body": "199", "period_days": 87.969, "soi_km": 112_000, "gm": 22_031.87},
    {"key": "venus", "name": "Venus", "id": "299", "body": "299", "period_days": 224.701, "soi_km": 616_000, "gm": 324_858.59},
    {"key": "earth", "name": "Earth", "id": "399", "body": "399", "period_days": 365.256, "soi_km": 924_000, "gm": 398_600.44},
    {"key": "moon", "name": "Moon", "id": "301", "body": "301", "period_days": 27.3217, "soi_km": 66_100, "gm": 4_902.80, "orbit": False, "flybys": False},
    {"key": "mars", "name": "Mars", "id": "499", "body": "499", "period_days": 686.980, "soi_km": 577_000, "gm": 42_828.37},
    {"key": "jupiter", "name": "Jupiter", "id": "5", "body": "599", "period_days": 4_332.59, "soi_km": 48_200_000, "gm": 126_686_531.9},
    {"key": "titan", "name": "Titan", "id": "606", "body": "606", "period_days": 15.945, "soi_km": 43_300, "gm": 8_978.14, "orbit": False, "flybys": False},
    {"key": "saturn", "name": "Saturn", "id": "6", "body": "699", "period_days": 10_759.22, "soi_km": 54_800_000, "gm": 37_931_206.2},
    {"key": "uranus", "name": "Uranus", "id": "7", "body": "799", "period_days": 30_688.5, "soi_km": 51_800_000, "gm": 5_793_951.3},
    {"key": "neptune", "name": "Neptune", "id": "8", "body": "899", "period_days": 60_195.0, "soi_km": 86_800_000, "gm": 6_835_099.5},
    {"key": "pluto", "name": "Pluto", "id": "999", "body": "999", "orbit_id": "9", "period_days": 90_560.0, "soi_km": 3_100_000, "gm": 869.6},
]

# Dwarf planets other than Pluto, kept apart from PLANETS because nothing orbits or flies past them today, so
# spacecraft discovery and flyby checks can skip them. IDs are small-body numbers ("1;" is Ceres). Horizons covers
# small bodies from 1600 to 2500, so the long orbits of Makemake and Eris start in the past to fit in one lap.
DWARF_PLANETS = [
    {"key": "ceres", "name": "Ceres", "id": "1;", "period_days": 1_682.0, "orbit_start": datetime(2026, 1, 1, tzinfo=timezone.utc)},
    {"key": "makemake", "name": "Makemake", "id": "136472;", "period_days": 111_764.0, "orbit_start": datetime(1873, 1, 1, tzinfo=timezone.utc)},
    {"key": "eris", "name": "Eris", "id": "136199;", "period_days": 204_170.0, "orbit_start": datetime(1746, 1, 1, tzinfo=timezone.utc)},
]
PLANET_BY_KEY = {planet["key"]: planet for planet in PLANETS}
ORBIT_START = datetime(2026, 1, 1, tzinfo=timezone.utc)


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def window_for(at: datetime) -> tuple[datetime, datetime]:
    day = at.astimezone(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return day - timedelta(days=WINDOW_DAYS), day + timedelta(days=WINDOW_DAYS)


def planet_distance(spacecraft_geocentric_km: np.ndarray, planets_geocentric_km: dict[str, np.ndarray]) -> tuple[str, float] | None:
    """The planet whose sphere of influence holds the spacecraft, and the distance to its centre (km)."""
    for key, position in planets_geocentric_km.items():
        if key == "earth":
            continue
        distance = float(np.linalg.norm(spacecraft_geocentric_km - position))
        if distance <= PLANET_BY_KEY[key]["soi_km"]:
            return key, distance
    return None


async def planet_states_geocentric(at: datetime) -> dict[str, np.ndarray]:
    """Geocentric positions of each planet body, for sphere-of-influence checks during discovery."""
    states = {}
    for planet in PLANETS:
        if planet["key"] == "earth":
            continue
        state = await horizons_service.with_retries(lambda body=planet["body"]: horizons_service.get_state(body, at))
        states[planet["key"]] = np.array(state["r"])
    return states


async def heliocentric(command: str | int, start: datetime, stop: datetime, step: str = "1 d", ttl: int | None = None) -> dict:
    return await horizons_service.get_vectors(
        command, start, stop, step, center=horizons_service.HELIOCENTRIC, ref_plane="ECLIPTIC",
        **({"ttl_seconds": ttl} if ttl else {}),
    )


def _series(vectors: dict) -> dict:
    samples = vectors["samples"]
    return {
        "times": [sample["t"] for sample in samples],
        "positions_km": [[round(value, 1) for value in sample["r"]] for sample in samples],
        "velocities_km_s": [[round(value, 6) for value in sample["v"]] for sample in samples],
    }


async def planets_trajectory(at: datetime, bodies: list[dict] = PLANETS) -> dict:
    """Daily heliocentric samples for every planet (or `bodies`) over the 2-year window around `at`.

    All bodies share one sampling grid, so `times` is given once at the top level and each planet
    only carries its own `times` if its grid differs. Positions are rounded to 1 km and velocities
    to 0.1 m/s, far below what the Sun-centred view can show, which keeps the response small.
    """
    start, stop = window_for(at)
    planets = {}
    shared_times = None
    fetched_at = None
    for planet in bodies:
        vectors = await heliocentric(planet["id"], start, stop, "1 d", PLANET_CACHE_TTL_SECONDS)
        fetched_at = vectors["fetched_at"]
        samples = vectors["samples"]
        times = [sample["t"] for sample in samples]
        if shared_times is None:
            shared_times = times
        entry = {
            "name": planet["name"],
            "positions_km": [[round(value) for value in sample["r"]] for sample in samples],
            "velocities_km_s": [[round(value, 4) for value in sample["v"]] for sample in samples],
        }
        if times != shared_times:
            entry["times"] = times
        planets[planet["key"]] = entry
    return {
        "start": _iso(start), "end": _iso(stop), "frame": "heliocentric-ecliptic-j2000", "fetched_at": fetched_at,
        "times": shared_times or [], "planets": planets,
    }


async def planet_orbits(bodies: list[dict] = PLANETS) -> dict:
    """One full orbit per planet (or per body in `bodies`), ~360 samples each, so even Neptune's 165-year orbit stays light."""
    orbits = {}
    fetched_at = None
    for planet in bodies:
        if not planet.get("orbit", True):
            continue
        start = planet.get("orbit_start", ORBIT_START)
        stop = start + timedelta(days=planet["period_days"])
        # Pluto's body ephemeris doesn't span a whole 248-year orbit, so its orbit line uses the barycentre.
        vectors = await heliocentric(planet.get("orbit_id", planet["id"]), start, stop, "360", PLANET_CACHE_TTL_SECONDS)
        fetched_at = vectors["fetched_at"]
        orbits[planet["key"]] = {"name": planet["name"], "positions_km": _series(vectors)["positions_km"]}
    return {"frame": "heliocentric-ecliptic-j2000", "fetched_at": fetched_at, "orbits": orbits}


async def dwarf_planets(at: datetime) -> dict:
    """Ceres, Makemake and Eris: daily samples as in planets_trajectory, plus one full orbit each."""
    trajectory = await planets_trajectory(at, DWARF_PLANETS)
    return {**trajectory, "orbits": (await planet_orbits(DWARF_PLANETS))["orbits"]}


async def spacecraft_trajectory(spacecraft_id: int, at: datetime) -> dict:
    start, stop = window_for(at)
    vectors = await heliocentric(spacecraft_id, start, stop, "1 d")
    return {
        "id": spacecraft_id,
        "start": _iso(start),
        "end": _iso(stop),
        "step_seconds": 86400,
        "frame": "heliocentric-ecliptic-j2000",
        "source": "JPL Horizons ephemeris",
        "fetched_at": vectors["fetched_at"],
        "cache_stale": vectors["cache_stale"],
        **_series(vectors),
    }


def orbital_elements(r: np.ndarray, v: np.ndarray, gm: float, pole: np.ndarray = np.array([0.0, 0.0, 1.0])) -> dict:
    """Classical elements from a planet-centred state (km, km/s); inclination is to the equator of `pole`, a unit vector."""
    radius = float(np.linalg.norm(r))
    speed = float(np.linalg.norm(v))
    h = np.cross(r, v)
    h_norm = float(np.linalg.norm(h))
    eccentricity_vector = np.cross(v, h) / gm - r / radius
    eccentricity = float(np.linalg.norm(eccentricity_vector))
    energy = speed**2 / 2 - gm / radius
    semi_major_axis = -gm / (2 * energy) if energy < 0 else None
    period = 2 * pi * sqrt(semi_major_axis**3 / gm) if semi_major_axis else None
    inclination = degrees(acos(max(-1.0, min(1.0, float(h @ pole) / h_norm)))) if h_norm else None
    return {
        "semi_major_axis_km": round(semi_major_axis, 1) if semi_major_axis else None,
        "eccentricity": round(eccentricity, 5),
        "inclination_deg": round(inclination, 3) if inclination is not None else None,
        "period_seconds": round(period, 1) if period else None,
        "bound": semi_major_axis is not None,
    }


def is_areostationary(elements: dict) -> bool:
    """Mars orbit with a period of one sol, near-circular and in Mars' equatorial plane."""
    period = elements.get("period_seconds")
    return bool(
        elements.get("bound") and period is not None
        and abs(period - MARS_SOL_SECONDS) <= AO_PERIOD_TOLERANCE_SECONDS
        and elements["eccentricity"] <= AO_MAX_ECCENTRICITY
        and elements["inclination_deg"] is not None and elements["inclination_deg"] <= AO_MAX_INCLINATION_DEG
    )


def _stamps(times: list[str]) -> list[float]:
    return [datetime.fromisoformat(time.replace("Z", "+00:00")).timestamp() for time in times]


def _interpolate_path(series: dict, at: datetime) -> tuple[np.ndarray, np.ndarray]:
    """Position (cubic Hermite, as the frontend draws it) and velocity at `at`, held at the ends of the samples."""
    stamps = _stamps(series["times"])
    positions, velocities = np.array(series["positions_km"], dtype=float), np.array(series["velocities_km_s"], dtype=float)
    when = min(max(at.timestamp(), stamps[0]), stamps[-1])
    position, velocity = hermite(stamps, positions, velocities, [when])
    return position[0], velocity[0]


def _icrf_to_ecliptic(vector: np.ndarray) -> np.ndarray:
    c, s = cos(OBLIQUITY), sin(OBLIQUITY)
    return np.array([vector[0], c * vector[1] + s * vector[2], c * vector[2] - s * vector[1]])


def _pole_ecliptic(planet_key: str, at: datetime) -> np.ndarray:
    return _icrf_to_ecliptic(surface_craft.body_to_icrf(planet_key, at)[:, 2])


def distance_metrics(spacecraft_r: np.ndarray, spacecraft_v: np.ndarray | None, earth_r: np.ndarray, earth_v: np.ndarray) -> dict:
    from_sun = float(np.linalg.norm(spacecraft_r))
    from_earth = float(np.linalg.norm(spacecraft_r - earth_r))
    return {
        "distance_from_sun_km": round(from_sun, 0),
        "distance_from_sun_au": round(from_sun / AU_KM, 4),
        "distance_from_earth_km": round(from_earth, 0),
        "distance_from_earth_au": round(from_earth / AU_KM, 4),
        "light_time_seconds": round(from_earth / LIGHT_KM_S, 1),
        "heliocentric_speed_km_s": None if spacecraft_v is None else round(float(np.linalg.norm(spacecraft_v)), 4),
        "speed_relative_to_earth_km_s": None if spacecraft_v is None else round(float(np.linalg.norm(spacecraft_v - earth_v)), 4),
    }


async def surface_state(spacecraft_id: int, planet_key: str, at: datetime) -> dict:
    """Where a rover or lander is on its planet: latitude, longitude and speed over the ground."""
    planet = PLANET_BY_KEY[planet_key]
    hour = at.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    vectors = await horizons_service.get_vectors(spacecraft_id, hour, hour + timedelta(minutes=1), "1 m", center=f"500@{planet['body']}")
    state = vectors["samples"][0]
    sample_time = datetime.fromisoformat(state["t"].replace("Z", "+00:00"))
    site = surface_craft.surface_site(planet_key, sample_time, np.array(state["r"]), np.array(state["v"]))
    return {"planet": planet["name"], "at": state["t"], **site}


async def spacecraft_metrics(spacecraft_id: int, classification: str, at: datetime, window_at: datetime | None = None,
                             surface: str | None = None) -> dict:
    # Reuse the trajectory and planet windows the map already loaded (window_at), so they come from cache,
    # unless `at` falls outside them: the samples would then be clamped to the window's edge.
    if window_at is not None:
        window_start, window_stop = window_for(window_at)
        if not window_start <= at <= window_stop:
            window_at = None
    trajectory = await spacecraft_trajectory(spacecraft_id, window_at or at)
    start, stop = window_for(window_at or at)
    earth = _series(await heliocentric("399", start, stop, "1 d", PLANET_CACHE_TTL_SECONDS))
    r, v = _interpolate_path(trajectory, at)
    earth_r, earth_v = _interpolate_path(earth, at)
    planet = PLANET_BY_KEY.get(classification.split(":", 1)[1]) if classification.startswith("planet-orbiter:") else None
    planet_orbit = site = None
    if planet and planet["key"] in surface_craft.ROTATION:
        # Daily samples can't describe an orbit of a few hours, so a craft at a planet is placed from the planet's own
        # path plus its fine position there. Without one, only its planet's distance is known, not its speed.
        planet_r, planet_v = _interpolate_path(_series(await heliocentric(planet["id"], start, stop, "1 d", PLANET_CACHE_TTL_SECONDS)), at)
        if surface:
            site = await surface_state(spacecraft_id, planet["key"], at)
            axes = surface_craft.body_to_icrf(planet["key"], at)
            offset = axes @ np.array(site["body_fixed_km"])
            spin = np.cross(axes[:, 2] * radians(surface_craft.ROTATION[planet["key"]]["rate"]) / 86_400, offset)
            r, v = planet_r + _icrf_to_ecliptic(offset), planet_v + _icrf_to_ecliptic(spin)
        else:
            hour = at.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
            try:
                vectors = await horizons_service.get_vectors(
                    spacecraft_id, hour, hour + timedelta(minutes=1), "1 m", center=f"500@{planet['body']}", ref_plane="ECLIPTIC",
                )
                state = vectors["samples"][0]
                local_r, local_v = np.array(state["r"]), np.array(state["v"])
                elements = orbital_elements(local_r, local_v, planet["gm"], _pole_ecliptic(planet["key"], at))
                tags = ["AO"] if planet["key"] == "mars" and is_areostationary(elements) else []
                planet_orbit = {"planet": planet["name"], "at": state["t"], **elements, "tags": tags}
                local_r, local_v = _coast(local_r, local_v, planet["gm"], (at - hour).total_seconds())
                r, v = planet_r + local_r, planet_v + local_v
            except horizons_service.NoEphemeris:
                # The weekly file can reach past the orbit Horizons has now (Mars Odyssey in December 2026). The
                # planet's distances and the ESA record still stand, so only the craft's own numbers are left out.
                r, v = planet_r, None
    distances = distance_metrics(r, v, earth_r, earth_v)
    first, last = _stamps([trajectory["times"][0], trajectory["times"][-1]])
    if not first <= at.timestamp() <= last:
        # Before its first or after its last sample the craft's place is unknown.
        distances = dict.fromkeys(distances)
    return {
        "at": _iso(at),
        **distances,
        "fetched_at": trajectory["fetched_at"],
        "cache_stale": trajectory["cache_stale"],
        "planet_orbit": planet_orbit,
        "surface": {"kind": surface, **site} if site else None,
    }


def _coast(r: np.ndarray, v: np.ndarray, gm: float, seconds: float) -> tuple[np.ndarray, np.ndarray]:
    """A planet-centred state `seconds` later on a two-body orbit (Runge–Kutta), for spans of up to an hour."""
    steps = max(1, round(abs(seconds) / 10))
    dt = seconds / steps
    pull = lambda p: -gm * p / np.linalg.norm(p) ** 3  # noqa: E731
    for _ in range(steps):
        k1r, k1v = v, pull(r)
        k2r, k2v = v + dt / 2 * k1v, pull(r + dt / 2 * k1r)
        k3r, k3v = v + dt / 2 * k2v, pull(r + dt / 2 * k2r)
        k4r, k4v = v + dt * k3v, pull(r + dt * k3r)
        r, v = r + dt / 6 * (k1r + 2 * k2r + 2 * k3r + k4r), v + dt / 6 * (k1v + 2 * k2v + 2 * k3v + k4v)
    return r, v


LOCAL_BLOCK_STEPS = int(os.getenv("LOCAL_TRAJECTORY_BLOCK_STEPS", "1000"))


async def local_trajectory(spacecraft_id: int, planet_key: str, at: datetime) -> dict:
    """A planet orbiter's path relative to its planet's centre, at a step sized to its orbit.

    Daily heliocentric samples can't describe an orbit of a few hours, so this asks Horizons for
    planet-centred ecliptic J2000 vectors at about 1/720 of the orbital period (1 to 60 minutes).
    Windows are cut into fixed blocks of LOCAL_BLOCK_STEPS steps, plus a quarter block on each side,
    so nearby requests share one cached Horizons query and the time asked for is never near an edge.
    """
    planet = PLANET_BY_KEY[planet_key]
    center = f"500@{planet['body']}"
    hour = at.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    probe = await horizons_service.get_vectors(spacecraft_id, hour, hour + timedelta(minutes=1), "1 m", center=center, ref_plane="ECLIPTIC")
    state = probe["samples"][0]
    elements = orbital_elements(np.array(state["r"]), np.array(state["v"]), planet["gm"])
    period = elements["period_seconds"] or 86_400.0
    step_minutes = int(min(60, max(1, round(period / 720 / 60))))
    block = timedelta(minutes=step_minutes * LOCAL_BLOCK_STEPS)
    epoch = datetime(2000, 1, 1, tzinfo=timezone.utc)
    index = (at.astimezone(timezone.utc) - epoch) // block
    start = epoch + index * block - block / 4
    stop = epoch + (index + 1) * block + block / 4
    vectors = await horizons_service.get_vectors(spacecraft_id, start, stop, f"{step_minutes} m", center=center, ref_plane="ECLIPTIC")
    return {
        "id": spacecraft_id,
        "planet": planet_key,
        "start": _iso(start),
        "end": _iso(stop),
        "step_seconds": step_minutes * 60,
        "period_seconds": elements["period_seconds"],
        "frame": f"{planet_key}-centred-ecliptic-j2000",
        "source": "JPL Horizons ephemeris",
        "fetched_at": vectors["fetched_at"],
        "cache_stale": vectors["cache_stale"],
        **_series(vectors),
    }


async def surface_position(spacecraft_id: int, planet_key: str, kind: str, at: datetime) -> dict:
    """A rover or lander's fixed spot on its planet (body-fixed km), instead of a path.

    The frontend turns the spot with the planet's rotation model, so the craft rides on the 3D globe.
    The spot is good for 30 days either side; rovers move only metres a day.
    """
    state = await surface_state(spacecraft_id, planet_key, at)
    day = at.astimezone(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return {
        "id": spacecraft_id,
        "planet": planet_key,
        "surface": kind,
        "start": _iso(day - timedelta(days=30)),
        "end": _iso(day + timedelta(days=30)),
        "body_fixed_km": state["body_fixed_km"],
        "latitude_deg": state["latitude_deg"],
        "longitude_deg": state["longitude_deg"],
        "frame": f"{planet_key}-body-fixed-iau",
        "source": "JPL Horizons ephemeris",
    }


# Flybys: a cruise spacecraft's daily samples can't show it swinging past a planet, so close passes get
# planet-centred samples, hourly across the pass and down to a minute around the closest approach.
FLYBY_MIN_KM = float(os.getenv("FLYBY_MIN_KM", "5000000"))
FLYBY_MAX_REACH_DAYS = 20  # hourly samples reach at most this far either side of the closest day
FLYBY_FINE_SAMPLES = 20  # fine samples per "closest distance / speed" at closest approach


def flyby_threshold_km(planet: dict) -> float:
    """A daily sample this close to a planet starts a pass. At least 5 million km, so a fast pass
    (up to ~3.5 million km a day) can't slip between two daily samples unnoticed."""
    return max(FLYBY_MIN_KM, planet["soi_km"])


def flyby_windows(times: list[str], spacecraft_km: np.ndarray, planet_by_time: dict[str, np.ndarray], threshold_km: float) -> list[tuple[int, int]]:
    """Runs of daily samples (first index, last index) within `threshold_km` of the planet, padded by a sample each side."""
    near = [
        time in planet_by_time and float(np.linalg.norm(spacecraft_km[index] - planet_by_time[time])) <= threshold_km
        for index, time in enumerate(times)
    ]
    windows = []
    index = 0
    while index < len(near):
        if not near[index]:
            index += 1
            continue
        first = index
        while index + 1 < len(near) and near[index + 1]:
            index += 1
        windows.append((max(0, first - 1), min(len(near) - 1, index + 1)))
        index += 1
    return windows


def limit_window(first: int, last: int, distances_km: np.ndarray) -> tuple[int, int]:
    """Shorten a long stay near a planet (ESCAPADE circled near Earth for a year) to the days around its closest point."""
    if last - first <= 2 * FLYBY_MAX_REACH_DAYS:
        return first, last
    closest = first + int(np.argmin(distances_km[first:last + 1]))
    return max(first, closest - FLYBY_MAX_REACH_DAYS), min(last, closest + FLYBY_MAX_REACH_DAYS)


def fine_step_minutes(closest_km: float, speed_km_s: float) -> int:
    """Step so the closest approach, which bends over about closest/speed seconds, gets ~20 samples."""
    if speed_km_s <= 0:
        return 60
    return int(min(60, max(1, round(closest_km / speed_km_s / FLYBY_FINE_SAMPLES / 60))))


def _minute(value: datetime, up: bool = False) -> datetime:
    floored = value.replace(second=0, microsecond=0)
    return floored + timedelta(minutes=1) if up and floored != value else floored


async def flybys(spacecraft_id: int, at: datetime) -> dict:
    """Close passes by planets within the trajectory window, as planet-centred ecliptic J2000 samples."""
    trajectory = await spacecraft_trajectory(spacecraft_id, at)
    start, stop = window_for(at)
    times = trajectory["times"]
    stamps = _stamps(times)
    positions = np.array(trajectory["positions_km"])
    passes = []
    for planet in PLANETS:
        if not planet.get("flybys", True):
            continue
        series = _series(await heliocentric(planet["id"], start, stop, "1 d", PLANET_CACHE_TTL_SECONDS))
        # Craft launched within the window are sampled at their launch's time of day, planets at midnight.
        planet_stamps = _stamps(series["times"])
        covered = [index for index, stamp in enumerate(stamps) if planet_stamps[0] <= stamp <= planet_stamps[-1]]
        if not covered:
            continue
        planet_km, _ = hermite(planet_stamps, np.array(series["positions_km"]), np.array(series["velocities_km_s"]), [stamps[index] for index in covered])
        by_time = {times[index]: position for index, position in zip(covered, planet_km)}
        distance = np.array([np.linalg.norm(positions[index] - by_time[time]) if time in by_time else np.inf for index, time in enumerate(times)])
        for first, last in flyby_windows(times, positions, by_time, flyby_threshold_km(planet)):
            first, last = limit_window(first, last, distance)
            pass_start = datetime.fromisoformat(times[first].replace("Z", "+00:00"))
            pass_stop = datetime.fromisoformat(times[last].replace("Z", "+00:00"))
            center = f"500@{planet['body']}"
            hourly = (await horizons_service.get_vectors(spacecraft_id, pass_start, pass_stop, "1 h", center=center, ref_plane="ECLIPTIC"))["samples"]
            if not hourly:
                continue
            distances = [float(np.linalg.norm(sample["r"])) for sample in hourly]
            closest = int(np.argmin(distances))
            closest_km = distances[closest]
            speed = float(np.linalg.norm(hourly[closest]["v"]))
            step = fine_step_minutes(closest_km, speed)
            samples = hourly
            if step < 60:
                closest_time = datetime.fromisoformat(hourly[closest]["t"].replace("Z", "+00:00"))
                reach = timedelta(seconds=max(6 * 3600, 2 * FLYBY_FINE_SAMPLES * closest_km / max(speed, 1e-6)))
                fine_start = _minute(max(pass_start, closest_time - reach))
                fine_stop = _minute(min(pass_stop, closest_time + reach), up=True)
                fine = (await horizons_service.get_vectors(spacecraft_id, fine_start, fine_stop, f"{step} m", center=center, ref_plane="ECLIPTIC"))["samples"]
                if fine:
                    samples = [s for s in hourly if s["t"] < fine[0]["t"]] + fine + [s for s in hourly if s["t"] > fine[-1]["t"]]
                    distances = [float(np.linalg.norm(sample["r"])) for sample in samples]
                    closest = int(np.argmin(distances))
                    closest_km = distances[closest]
            passes.append({
                "planet": planet["key"],
                "start": samples[0]["t"],
                "end": samples[-1]["t"],
                "closest_time": samples[closest]["t"],
                "closest_km": round(closest_km, 1),
                "step_seconds": step * 60,
                **_series({"samples": samples}),
            })
    passes.sort(key=lambda item: item["start"])
    return {"id": spacecraft_id, "start": _iso(start), "end": _iso(stop), "frame": "planet-centred-ecliptic-j2000", "flybys": passes}
