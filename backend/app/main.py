from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.services.tle_service import get_iss_tle
from app.services.orbital_engine import position_at, orbit_at, orbital_parameters

app = FastAPI(title="sat-orbit API", version="0.1.0", description="Satellite positions predicted from public orbital elements.")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://localhost"], allow_methods=["*"], allow_headers=["*"])

@app.get("/api/health")
def health():
    return {"status": "ok", "service": "sat-orbit-api"}

@app.get("/api/satellites")
async def satellites():
    tle = await get_iss_tle()
    return [{"id": 25544, "name": tle.name, "norad_id": 25544, "tle_epoch": tle.epoch.isoformat(), "tle_age_hours": tle.age_hours}]

@app.get("/api/satellites/{satellite_id}")
async def satellite_detail(satellite_id: int):
    if satellite_id != 25544:
        raise HTTPException(404, "Satellite not found. The MVP currently tracks the ISS (NORAD 25544).")
    tle = await get_iss_tle()
    return {"id": 25544, "name": tle.name, "norad_id": 25544, "line1": tle.line1, "line2": tle.line2, "tle_epoch": tle.epoch.isoformat(), "tle_age_hours": tle.age_hours, "orbital_parameters": orbital_parameters(tle)}

@app.get("/api/satellites/{satellite_id}/position")
async def satellite_position(satellite_id: int, at: datetime | None = None):
    if satellite_id != 25544:
        raise HTTPException(404, "Satellite not found.")
    tle = await get_iss_tle()
    try:
        return position_at(tle, at or datetime.now(timezone.utc))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

@app.get("/api/satellites/{satellite_id}/orbit")
async def satellite_orbit(satellite_id: int, at: datetime | None = None, minutes: int = 100, step_seconds: int = 60):
    if satellite_id != 25544:
        raise HTTPException(404, "Satellite not found.")
    if minutes < 1 or minutes > 1440 or step_seconds < 10 or step_seconds > 3600:
        raise HTTPException(422, "minutes must be 1–1440 and step_seconds 10–3600.")
    try:
        return {"satellite_id": 25544, "positions": orbit_at(await get_iss_tle(), at or datetime.now(timezone.utc), minutes, step_seconds)}
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
