from pydantic import BaseModel, Field, field_validator

class GroundStationCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    altitude_m: float = Field(default=0, ge=-500, le=9000)
    min_elevation_deg: float = Field(default=10, ge=0, le=90)

    @field_validator("name")
    @classmethod
    def trim_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Ground station name cannot be blank.")
        return value

class GroundStation(GroundStationCreate):
    id: int
