# Orbital mechanics notes

TLE values are mean orbital elements fitted for use with the SGP4 propagator. They are not instantaneous spacecraft telemetry. SGP4 returns a position and velocity in the True Equator Mean Equinox (TEME) frame. For rendering against an Earth-fixed globe, Astropy transforms the TEME position to ITRS at the same observation time. The resulting geocentric Cartesian coordinates are converted to geodetic latitude, longitude and height by the Earth-location model.

All API timestamps are UTC. A TLE's epoch and age are included in responses because prediction error grows as the elements become stale. The displayed ISS orbital parameter figures are representative reference values in this initial interface; later versions should derive every displayed parameter from the selected TLE.
