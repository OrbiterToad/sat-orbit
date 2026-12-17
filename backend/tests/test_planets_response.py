"""The planets response shares one time list instead of repeating it for every body (it was 736 kB)."""

import asyncio
from datetime import datetime, timezone

from app.services import deep_space_service as deep


def test_planets_share_one_time_list(monkeypatch):
    times = [f"2026-01-{day:02d}T00:00:00Z" for day in range(1, 4)]

    async def fake_heliocentric(body_id, start, stop, step, ttl=None):
        return {"fetched_at": "2026-01-01T00:00:00Z", "samples": [
            {"t": t, "r": [1.2345e8 + i, 2.5, -3.49], "v": [29.123456, 0.000049, -1.98764]} for i, t in enumerate(times)
        ]}

    monkeypatch.setattr(deep, "heliocentric", fake_heliocentric)
    data = asyncio.run(deep.planets_trajectory(datetime(2026, 1, 2, tzinfo=timezone.utc)))
    assert data["times"] == times
    for planet in data["planets"].values():
        assert "times" not in planet
        assert len(planet["positions_km"]) == len(times)
    first = next(iter(data["planets"].values()))
    assert first["positions_km"][0] == [123450000, 2, -3]
    assert first["velocities_km_s"][0] == [29.1235, 0.0, -1.9876]
