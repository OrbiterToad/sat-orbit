"""How each catalogue satellite is built: its platform ("bus"), maker and GCAT's sizes and shape.

Sources:
- GCAT, Jonathan McDowell's General Catalog of Artificial Space Objects (CC BY 4.0,
  https://planet4589.org/space/gcat/), which names the bus for almost every satellite.
- Wikidata's "spacecraft bus" (P707), only where GCAT has none.

The data changes slowly, so a weekly workflow (.github/workflows/spacecraft-build.yml) builds
spacecraft_build.json for the satellites in the CelesTrak catalogue and saves it on the
orbital-data branch. The API reads that copy, falling back to the snapshot bundled here.

Run `python -m app.services.spacecraft_build` with TLE_CACHE_PATH set to rebuild the file.
"""

import asyncio
import csv
import json
import logging
import os
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx

logger = logging.getLogger(__name__)

GCAT_URL = "https://planet4589.org/space/gcat/tsv/cat/satcat.tsv"
WIKIDATA_URL = "https://query.wikidata.org/sparql"
USER_AGENT = "sat-orbit/1.0 (https://github.com/OrbiterToad/sat-orbit)"
BUNDLED_PATH = Path(__file__).resolve().parent.parent / "static_data" / "spacecraft_build.json"
PUBLISHED_URL = os.getenv(
    "SPACECRAFT_BUILD_URL",
    "https://raw.githubusercontent.com/OrbiterToad/sat-orbit/orbital-data/spacecraft_build.json",
)
REFRESH_SECONDS = 24 * 3600

_data: dict[str, dict] | None = None
_next_check = 0.0
_lock = asyncio.Lock()


def _blank(value: str | None) -> bool:
    return value is None or value.strip() in ("", "-")


def _number(value: str | None) -> float | None:
    if _blank(value):
        return None
    try:
        number = float(value)
    except ValueError:
        return None
    return number if number > 0 else None


def parse_gcat(text: str, wanted: set[int]) -> dict[str, dict]:
    """Rows of GCAT's satcat.tsv for the wanted NORAD numbers, trimmed to the build fields."""
    lines = text.splitlines()
    header = next((line for line in lines if line.startswith("#JCAT")), None)
    if header is None:
        raise ValueError("GCAT satcat has no header row.")
    columns = header.lstrip("#").split("\t")
    rows = csv.DictReader((line for line in lines if not line.startswith("#")), fieldnames=columns, delimiter="\t", quoting=csv.QUOTE_NONE)
    out: dict[str, dict] = {}
    for row in rows:
        try:
            norad = int((row.get("Satcat") or "").strip())
        except ValueError:
            continue
        if norad not in wanted:
            continue
        clean = lambda key: None if _blank(row.get(key)) else row[key].strip()  # noqa: E731
        out[str(norad)] = {
            "bus": clean("Bus"),
            "manufacturer": clean("Manufacturer"),
            "shape": clean("Shape"),
            "length_m": _number(row.get("Length")),
            "diameter_m": _number(row.get("Diameter")),
            "span_m": _number(row.get("Span")),
            "source": "GCAT",
        }
    return out


async def _wikidata_buses(client: httpx.AsyncClient, norad_ids: list[int]) -> dict[str, str]:
    """Wikidata's spacecraft bus label for each NORAD number that has one."""
    buses: dict[str, str] = {}
    for start in range(0, len(norad_ids), 400):
        values = " ".join(f'"{norad}"' for norad in norad_ids[start:start + 400])
        query = (
            "SELECT ?norad ?busLabel WHERE { VALUES ?norad { " + values + " } ?item wdt:P377 ?norad ; wdt:P707 ?bus . "
            'SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }'
        )
        response = await client.post(WIKIDATA_URL, data={"query": query, "format": "json"},
                                     headers={"Accept": "application/sparql-results+json"})
        response.raise_for_status()
        for binding in response.json()["results"]["bindings"]:
            label = binding.get("busLabel", {}).get("value")
            if label and not label.startswith("Q"):
                buses.setdefault(binding["norad"]["value"], label)
    return buses


async def build(norad_ids: set[int]) -> dict:
    async with httpx.AsyncClient(timeout=120, follow_redirects=True, headers={"User-Agent": USER_AGENT}) as client:
        response = await client.get(GCAT_URL)
        response.raise_for_status()
        records = parse_gcat(response.text, norad_ids)
        lacking = sorted(norad for norad in norad_ids if not records.get(str(norad), {}).get("bus"))
        try:
            buses = await _wikidata_buses(client, lacking) if lacking else {}
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            logger.warning("Wikidata bus lookup failed, keeping GCAT only: %r", exc)
            buses = {}
    for norad, bus in buses.items():
        records.setdefault(norad, {"bus": None, "manufacturer": None, "shape": None, "length_m": None,
                                   "diameter_m": None, "span_m": None, "source": "Wikidata"})
        records[norad]["bus"] = bus
        records[norad]["bus_source"] = "Wikidata"
    return {
        "built_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "sources": {"GCAT": "https://planet4589.org/space/gcat/", "Wikidata": "https://www.wikidata.org/wiki/Property:P707"},
        "records": dict(sorted(records.items(), key=lambda item: int(item[0]))),
    }


def _load_bundled() -> dict[str, dict]:
    try:
        return json.loads(BUNDLED_PATH.read_text(encoding="utf-8"))["records"]
    except (OSError, ValueError, KeyError):
        return {}


async def lookup(norad_id: int) -> dict | None:
    """The build record for a NORAD number, or None. Refreshes from the orbital-data branch daily."""
    global _data, _next_check
    async with _lock:
        if _data is None:
            _data = _load_bundled()
        if time.monotonic() >= _next_check:
            _next_check = time.monotonic() + REFRESH_SECONDS
            try:
                async with httpx.AsyncClient(timeout=8, follow_redirects=True) as client:
                    response = await client.get(PUBLISHED_URL)
                    response.raise_for_status()
                    records = response.json()["records"]
                if isinstance(records, dict) and records:
                    _data = records
            except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
                logger.info("Published spacecraft build data unavailable, using the bundled copy: %r", exc)
    return _data.get(str(norad_id))


def _catalogue_ids(path: Path) -> set[int]:
    from app.services.tle_service import from_alpha5

    payload = json.loads(path.read_text(encoding="utf-8"))
    return {from_alpha5(record["line1"][2:7]) for record in payload.get("records", []) if not record.get("is_demo")}


async def _main() -> None:
    source = Path(os.environ["TLE_CACHE_PATH"])
    target = Path(os.getenv("SPACECRAFT_BUILD_PATH", source.with_name("spacecraft_build.json")))
    ids = _catalogue_ids(source)
    result = await build(ids)
    target.write_text(json.dumps(result, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    with_bus = sum(1 for record in result["records"].values() if record.get("bus"))
    print(f"Spacecraft build data: {len(result['records'])} of {len(ids)} satellites, {with_bus} with a bus.")


if __name__ == "__main__":
    asyncio.run(_main())
