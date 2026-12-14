# Orbital mechanics notes

TLE values are mean orbital elements fitted for use with the SGP4 propagator. They are not instantaneous spacecraft telemetry. SGP4 returns a position and velocity in the True Equator Mean Equinox (TEME) frame. For rendering against an Earth-fixed globe, Astropy transforms the TEME position to ITRS at the same observation time. The resulting geocentric Cartesian coordinates are converted to geodetic latitude, longitude and height by the Earth-location model.

All API timestamps are UTC. A TLE's epoch and age are included in responses because prediction error grows as the elements become stale. The displayed ISS orbital parameter figures are representative reference values in this initial interface; later versions should derive every displayed parameter from the selected TLE.

## Orbit-type tags

Orbit types are derived from the TLE's mean inclination *i*, eccentricity *e* and mean motion *n*. They are tags next to the altitude class (LEO, MEO, GEO, HEO), because a typical sun-synchronous orbit is also LEO and polar.

- **PO (polar):** inclination between `ORBIT_POLAR_MIN_INCLINATION_DEG` and `ORBIT_POLAR_MAX_INCLINATION_DEG` (default 80°–100°).
- **SSO (sun-synchronous):** the nodal precession rate from Earth's J2 oblateness,
  `Ω̇ = −(3/2) · n · J2 · (R_E / p)² · cos i`, with `a = (μ / n²)^(1/3)` and `p = a(1 − e²)`,
  is within `ORBIT_SSO_TOLERANCE_DEG_PER_DAY` (default ±0.1°/day) of the mean Sun's apparent motion, 360° / 365.2422 days ≈ +0.9856°/day. Constants: μ = 398,600.4418 km³/s², R_E = 6,378.137 km, J2 = 1.08262668 × 10⁻³.
- **LTAN:** for SSO satellites, the local time of the ascending node at TLE epoch is `12 h + (RAAN − α☉) / 15°`, wrapped to 0–24 h, where α☉ is the Sun's right ascension from the Astronomical Almanac's low-precision formula (about 0.01°). The descending node is 12 hours later. TLE RAAN is in the TEME frame, which differs from the mean equinox of date by well under a minute of local time.

The thresholds are read from the backend environment and do not affect `category`.
