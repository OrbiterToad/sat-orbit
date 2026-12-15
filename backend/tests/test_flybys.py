"""Close passes by planets get finer samples: daily samples alone cut straight past a flyby."""

import numpy as np

from app.services import deep_space_service as deep


def test_flyby_window_found_and_padded():
    times = [f"2026-01-{day:02d}T00:00:00Z" for day in range(1, 11)]
    planet = {time: np.zeros(3) for time in times}
    # Approaches to 1 million km on day 5, inside 5 million km on days 4 to 6.
    distances = [20e6, 15e6, 9e6, 4e6, 1e6, 3e6, 8e6, 14e6, 20e6, 26e6]
    spacecraft = np.array([[d, 0.0, 0.0] for d in distances])
    assert deep.flyby_windows(times, spacecraft, planet, 5e6) == [(2, 6)]


def test_no_window_when_far():
    times = ["2026-01-01T00:00:00Z", "2026-01-02T00:00:00Z"]
    spacecraft = np.array([[9e6, 0, 0], [8e6, 0, 0]])
    assert deep.flyby_windows(times, spacecraft, {time: np.zeros(3) for time in times}, 5e6) == []


def test_fine_step_scales_with_closest_approach():
    assert deep.fine_step_minutes(7_000, 12) == 1  # low Earth flyby: one-minute samples
    assert deep.fine_step_minutes(300_000, 10) == 25
    assert deep.fine_step_minutes(5_000_000, 10) == 60  # distant pass: hourly is enough
