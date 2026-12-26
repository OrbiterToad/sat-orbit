"""Which Wikimedia Commons picture and category show each catalogue satellite, from Wikidata.

Wikidata links photos to catalogue numbers, so this finds them whatever a satellite is called:
names like "CSS (TIANHE)" or "COSMOS 2501 (702K)" match no photo captions.

Wikidata limits how often it can be asked, so visitors never wait for it: the weekly job in
.github/workflows/spacecraft-build.yml asks for the whole catalogue in a few queries and saves
image_links.json on the orbital-data branch. The API reads that copy, falling back to the one here.

Run `python -m app.services.image_links` with TLE_CACHE_PATH set to rebuild the file.
"""

import asyncio
import json
import logging
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote

import httpx

from app.services.spacecraft_build import USER_AGENT, WIKIDATA_URL

logger = logging.getLogger(__name__)

BUNDLED_PATH = Path(__file__).resolve().parent.parent / "static_data" / "image_links.json"
PUBLISHED_URL = os.getenv(
    "IMAGE_LINKS_URL",
    "https://raw.githubusercontent.com/OrbiterToad/sat-orbit/orbital-data/image_links.json",
)
REFRESH_SECONDS = 24 * 3600
BATCH = 200
MAX_FILES = 4

_data: dict[str, dict] | None = None
_next_check = 0.0
_lock = asyncio.Lock()


def _query(craft: list[tuple[str, int | None, str | None]]) -> str:
    """Pictures and categories for (key, NORAD number, COSPAR ID) rows."""
    norad, cospar = [], []
    for key, number, designator in craft:
        if number is not None:
            # Wikidata holds NORAD numbers with and without leading zeros.
            norad += [f"({json.dumps(key)} {json.dumps(text)})" for text in dict.fromkeys((f"{number:05d}", str(number)))]
        if designator:
            cospar.append(f"({json.dumps(key)} {json.dumps(designator)})")
    parts = []
    if norad:
        parts.append("{ VALUES (?key ?norad) { " + " ".join(norad) + " } ?item wdt:P377 ?norad. }")
    if cospar:
        parts.append("{ VALUES (?key ?cospar) { " + " ".join(cospar) + " } ?item wdt:P247 ?cospar. }")
    return ("SELECT DISTINCT ?key ?image ?category WHERE { " + " UNION ".join(parts)
            + " OPTIONAL { ?item wdt:P18 ?image. } OPTIONAL { ?item wdt:P373 ?category. } }")


def parse(rows: list[dict]) -> dict[str, dict]:
    links: dict[str, dict] = {}
    for row in rows:
        link = links.setdefault(row["key"]["value"], {"files": [], "category": None})
        if "image" in row:
            name = unquote(row["image"]["value"].rsplit("/", 1)[-1]).replace("_", " ")
            if name not in link["files"] and len(link["files"]) < MAX_FILES:
                link["files"].append(name)
        category = row.get("category", {}).get("value")
        # "Himawari 8 images" holds pictures taken by the satellite, not of it.
        if category and not link["category"] and not category.lower().endswith(" images"):
            link["category"] = category
    return {key: link for key, link in links.items() if link["files"] or link["category"]}


async def fetch(client: httpx.AsyncClient, craft: list[tuple[str, int | None, str | None]]) -> dict[str, dict]:
    response = await client.post(WIKIDATA_URL, data={"query": _query(craft), "format": "json"},
                                 headers={"User-Agent": USER_AGENT, "Accept": "application/sparql-results+json"})
    response.raise_for_status()
    return parse(response.json()["results"]["bindings"])


def _load_bundled() -> dict[str, dict]:
    try:
        return json.loads(BUNDLED_PATH.read_text(encoding="utf-8"))["records"]
    except (OSError, ValueError, KeyError):
        return {}


async def lookup(norad_id: int) -> dict | None:
    """The Commons files and category of a NORAD number, or None. Refreshes from the orbital-data branch daily."""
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
                logger.info("Published image links unavailable, using the bundled copy: %r", exc)
    return _data.get(str(norad_id))


def _catalogue(path: Path) -> list[tuple[str, int, str | None]]:
    from app.services.tle_service import TLE

    now = datetime.now(timezone.utc)
    records = json.loads(path.read_text(encoding="utf-8")).get("records", [])
    tles = [TLE(record["name"], record["line1"], record["line2"], now) for record in records if not record.get("is_demo")]
    return [(str(tle.norad_id), tle.norad_id, tle.cospar_id) for tle in tles]


async def _main() -> None:
    source = Path(os.environ["TLE_CACHE_PATH"])
    target = Path(os.getenv("IMAGE_LINKS_PATH", source.with_name("image_links.json")))
    craft = _catalogue(source)
    records: dict[str, dict] = {}
    async with httpx.AsyncClient(timeout=90, follow_redirects=True) as client:
        for start in range(0, len(craft), BATCH):
            records.update(await fetch(client, craft[start:start + BATCH]))
            await asyncio.sleep(2)
    write(target, records)
    print(f"Image links: {len(records)} of {len(craft)} satellites.")


def write(target: Path, records: dict[str, dict]) -> None:
    payload = {
        "built_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "source": "Wikidata (CC0), https://www.wikidata.org/",
        "records": dict(sorted(records.items(), key=lambda item: int(item[0]))),
    }
    target.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    asyncio.run(_main())
