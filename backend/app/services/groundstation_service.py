import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

DEFAULT_DATA_DIR = Path(__file__).resolve().parents[2] / ".data"
DATA_DIR = Path(os.getenv("DATA_DIR", str(DEFAULT_DATA_DIR)))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DATABASE = DATA_DIR / "sat-orbit.sqlite3"

def _connect() -> sqlite3.Connection:
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    connection.execute("""CREATE TABLE IF NOT EXISTS groundstations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        altitude_m REAL NOT NULL DEFAULT 0,
        min_elevation_deg REAL NOT NULL DEFAULT 10
    )""")
    return connection

@contextmanager
def _database():
    connection = _connect()
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

def list_groundstations() -> list[dict]:
    with _database() as connection:
        rows = connection.execute("SELECT id,name,latitude,longitude,altitude_m,min_elevation_deg FROM groundstations ORDER BY name").fetchall()
        return [dict(row) for row in rows]

def create_groundstation(station: dict) -> dict:
    with _database() as connection:
        cursor = connection.execute(
            "INSERT INTO groundstations (name,latitude,longitude,altitude_m,min_elevation_deg) VALUES (?,?,?,?,?)",
            (station["name"].strip(), station["latitude"], station["longitude"], station["altitude_m"], station["min_elevation_deg"]),
        )
        row = connection.execute("SELECT id,name,latitude,longitude,altitude_m,min_elevation_deg FROM groundstations WHERE id=?", (cursor.lastrowid,)).fetchone()
        return dict(row)

def get_groundstation(station_id: int) -> dict | None:
    with _database() as connection:
        row = connection.execute("SELECT id,name,latitude,longitude,altitude_m,min_elevation_deg FROM groundstations WHERE id=?", (station_id,)).fetchone()
        return dict(row) if row else None

def delete_groundstation(station_id: int) -> bool:
    with _database() as connection:
        cursor = connection.execute("DELETE FROM groundstations WHERE id=?", (station_id,))
        return cursor.rowcount > 0
