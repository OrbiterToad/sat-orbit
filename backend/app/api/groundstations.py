from fastapi import APIRouter, HTTPException

from app.models.groundstation import GroundStation, GroundStationCreate
from app.services.groundstation_service import create_groundstation, delete_groundstation, list_groundstations

router = APIRouter(prefix="/api/groundstations", tags=["groundstations"])

@router.get("", response_model=list[GroundStation])
def get_groundstations():
    return list_groundstations()

@router.post("", response_model=GroundStation, status_code=201)
def add_groundstation(station: GroundStationCreate):
    return create_groundstation(station.model_dump())

@router.delete("/{station_id}", status_code=204)
def remove_groundstation(station_id: int):
    if not delete_groundstation(station_id):
        raise HTTPException(404, "Ground station not found.")
