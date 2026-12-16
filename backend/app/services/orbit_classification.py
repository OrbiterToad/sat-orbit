"""Orbit-type tags, mission collections and object kinds derived from TLE data.

This module stays free of astropy so the catalogue refresh job can import it.
"""

import os
import re
from datetime import datetime, timezone
from math import atan2, cos, degrees, pi, radians, sin

EARTH_GM_KM3_S2 = 398600.4418
EARTH_RADIUS_KM = 6378.137
EARTH_J2 = 1.08262668e-3
# The mean Sun moves 360° per tropical year along the ecliptic.
SUN_MEAN_MOTION_DEG_PER_DAY = 360 / 365.2422

POLAR_MIN_INCLINATION_DEG = float(os.getenv("ORBIT_POLAR_MIN_INCLINATION_DEG", "80"))
POLAR_MAX_INCLINATION_DEG = float(os.getenv("ORBIT_POLAR_MAX_INCLINATION_DEG", "100"))
SSO_TOLERANCE_DEG_PER_DAY = float(os.getenv("ORBIT_SSO_TOLERANCE_DEG_PER_DAY", "0.1"))

# CelesTrak groups that define each mission collection, in display order.
MISSION_COLLECTION_GROUPS = {
    "weather": ("weather",),
    "earth-observation": ("resource",),
    "navigation": ("gnss", "gps-ops"),
    "stations": ("stations",),
    "science": ("science",),
}
# CelesTrak's group of objects launched (catalogued) in the last 30 days.
RECENT_GROUP = "last-30-days"
# Offline sample spacecraft keep their collections when CelesTrak group data is unavailable.
SAMPLE_COLLECTIONS = {
    25544: ("stations",),
    33591: ("weather",),
    49260: ("earth-observation",),
    25994: ("earth-observation",),
    32783: ("earth-observation",),
}

ROCKET_BODY_NAME = re.compile(r"\bR/B\b|\bAKM\b|\bPKM\b", re.IGNORECASE)
DEBRIS_NAME = re.compile(r"\bDEB\b|\bDEBRIS\b|\bCOOLANT\b|\bFRAG\b", re.IGNORECASE)


def object_kind(name: str) -> str:
    """Classify catalogue entries by CelesTrak naming conventions."""
    if DEBRIS_NAME.search(name):
        return "debris"
    if ROCKET_BODY_NAME.search(name):
        return "rocket-body"
    return "payload"


def mean_elements(line2: str) -> tuple[float, float, float, float]:
    """Return inclination (°), RAAN (°), eccentricity and mean motion (rev/day) from TLE line 2."""
    return (
        float(line2[8:16]),
        float(line2[17:25]),
        int(line2[26:33]) / 10_000_000,
        float(line2[52:63]),
    )


def nodal_precession_deg_per_day(inclination_deg: float, eccentricity: float, mean_motion_rev_day: float) -> float:
    """First-order J2 nodal precession: Ω̇ = −3/2 · n · J2 · (R_E / p)² · cos i."""
    n = mean_motion_rev_day * 2 * pi / 86400
    semi_major_axis = (EARTH_GM_KM3_S2 / n**2) ** (1 / 3)
    semi_latus_rectum = semi_major_axis * (1 - eccentricity**2)
    rate_rad_s = -1.5 * n * EARTH_J2 * (EARTH_RADIUS_KM / semi_latus_rectum) ** 2 * cos(radians(inclination_deg))
    return degrees(rate_rad_s) * 86400


def is_polar(inclination_deg: float) -> bool:
    return POLAR_MIN_INCLINATION_DEG <= inclination_deg <= POLAR_MAX_INCLINATION_DEG


def is_sun_synchronous(precession_deg_per_day: float) -> bool:
    return abs(precession_deg_per_day - SUN_MEAN_MOTION_DEG_PER_DAY) <= SSO_TOLERANCE_DEG_PER_DAY


def orbit_tags(line2: str) -> list[str]:
    inclination, _, eccentricity, mean_motion = mean_elements(line2)
    tags = []
    if is_sun_synchronous(nodal_precession_deg_per_day(inclination, eccentricity, mean_motion)):
        tags.append("SSO")
    if is_polar(inclination):
        tags.append("PO")
    return tags


def sun_right_ascension_deg(at: datetime) -> float:
    """Low-precision apparent solar right ascension (Astronomical Almanac, about 0.01° accuracy)."""
    if at.tzinfo is None:
        at = at.replace(tzinfo=timezone.utc)
    days = (at - datetime(2000, 1, 1, 12, tzinfo=timezone.utc)).total_seconds() / 86400
    mean_longitude = 280.460 + 0.9856474 * days
    mean_anomaly = radians(357.528 + 0.9856003 * days)
    ecliptic_longitude = radians(mean_longitude + 1.915 * sin(mean_anomaly) + 0.020 * sin(2 * mean_anomaly))
    obliquity = radians(23.439 - 0.0000004 * days)
    return degrees(atan2(cos(obliquity) * sin(ecliptic_longitude), cos(ecliptic_longitude))) % 360


def local_time_of_ascending_node_hours(raan_deg: float, at: datetime) -> float:
    """Mean local solar time at the ascending node: noon plus the node's angle east of the Sun."""
    return (12 + (raan_deg - sun_right_ascension_deg(at)) / 15) % 24


def mission_collections(norad_id: int, group_ids: dict[str, set[int]]) -> list[str]:
    collections = [
        collection
        for collection, groups in MISSION_COLLECTION_GROUPS.items()
        if any(norad_id in group_ids.get(group, ()) for group in groups)
    ]
    for collection in SAMPLE_COLLECTIONS.get(norad_id, ()):
        if collection not in collections:
            collections.append(collection)
    return [collection for collection in MISSION_COLLECTION_GROUPS if collection in collections]


def recently_launched(norad_id: int, group_ids: dict[str, set[int]]) -> bool:
    return norad_id in group_ids.get(RECENT_GROUP, ())
