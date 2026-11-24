from fastapi import APIRouter

from app.models.groundstation import GroundStation, GroundStationCreate
from app.services.groundstation_service import create_groundstation, list_groundstations

router = APIRouter(prefix="/api/groundstations", tags=["groundstations"])

@router.get("", response_model=list[GroundStation])
def get_groundstations():
    return list_groundstations()

@router.post("", response_model=GroundStation, status_code=201)
def add_groundstation(station: GroundStationCreate):
    return create_groundstation(station.model_dump())
