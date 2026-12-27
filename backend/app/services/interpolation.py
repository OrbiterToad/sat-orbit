"""Positions between Horizons samples.

A craft whose ephemeris begins at launch is sampled at, say, 21:38 each day, while the Sun and planets are sampled
on the hour or at midnight. Comparing the two needs the bodies' positions at the craft's own times.
"""

import bisect

import numpy as np


def hermite(stamps: list[float], positions: np.ndarray, velocities: np.ndarray, wanted: list[float]) -> tuple[np.ndarray, np.ndarray]:
    """Positions (km) and velocities (km/s) at the `wanted` times (seconds), by cubic Hermite interpolation.

    Every wanted time must lie within the samples. At a sample's own time the sample is returned unchanged.
    """
    if len(stamps) == 1:
        return np.repeat(positions[:1], len(wanted), axis=0), np.repeat(velocities[:1], len(wanted), axis=0)
    high = np.array([min(max(bisect.bisect_left(stamps, time), 1), len(stamps) - 1) for time in wanted])
    low = high - 1
    times = np.asarray(stamps)
    span = (times[high] - times[low])[:, None]
    t = (np.asarray(wanted) - times[low])[:, None] / span
    p0, p1, v0, v1 = positions[low], positions[high], velocities[low], velocities[high]
    position = ((2 * t**3 - 3 * t**2 + 1) * p0 + (t**3 - 2 * t**2 + t) * span * v0
                + (-2 * t**3 + 3 * t**2) * p1 + (t**3 - t**2) * span * v1)
    return position, v0 + (v1 - v0) * t
