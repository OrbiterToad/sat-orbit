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

## Deep-space values

All deep-space values are computed from JPL Horizons state vectors (heliocentric ecliptic J2000; r in km, v in km/s). sat-orbit does not propagate these spacecraft; it interpolates between daily Horizons samples with cubic Hermite interpolation using the velocities.

| Value | Calculation |
|---|---|
| Distance from Sun | \|r_sc\| |
| Distance from Earth | \|r_sc − r_earth\| at the same time |
| One-way light time | distance from Earth / c, with c = 299,792.458 km/s |
| Heliocentric speed | \|v_sc\| |
| Speed relative to Earth | \|v_sc − v_earth\| |
| AU | km / 149,597,870.7 |
| Planet-orbiter elements | from the planet-centred state in the planet's body-equator frame: specific energy gives a = −μ/2ε, the eccentricity vector gives e, the angular momentum's z-component gives i, and T = 2π√(a³/μ) |
| Areostationary (AO) | Mars orbiter with T within `AO_PERIOD_TOLERANCE_SECONDS` (600 s) of one sol (88,775.244 s), e ≤ `AO_MAX_ECCENTRICITY` (0.01) and i ≤ `AO_MAX_INCLINATION_DEG` (1°). No current spacecraft is expected to qualify. |

Horizons keeps predicting paths for spacecraft that have gone silent, so a position does not mean the spacecraft is active. Active status comes from ESA DISCOSweb when available and is otherwise shown as unknown.
