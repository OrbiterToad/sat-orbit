import asyncio
import json
from collections import OrderedDict
import os
from datetime import datetime, timezone
from pathlib import Path

import httpx

from app.services import source_health
from app.services.cache_store import read_cache, write_cache

WIKIDATA_ENDPOINT = "https://query-next.wikidata.org/sparql"
WIKIPEDIA_ENDPOINT = "https://en.wikipedia.org/w/api.php"
USER_AGENT = "sat-orbit/0.1 (https://github.com/OrbiterToad/sat-orbit)"
CACHE_SIZE = 1024
SUMMARY_TTL = 7 * 24 * 3600
MISSING_TTL = 12 * 3600
CACHE_DIR = Path(os.getenv("DATA_DIR", "/data")) / "mission_summaries"

_cache: OrderedDict[tuple[int | None, str | None], tuple[datetime, dict]] = OrderedDict()
_lookup_locks = tuple(asyncio.Lock() for _ in range(16))


async def _find_title(client: httpx.AsyncClient, property_id: str, identifier: str) -> str | None:
    query = f"""
        PREFIX wdt: <http://www.wikidata.org/prop/direct/>
        PREFIX schema: <http://schema.org/>
        SELECT DISTINCT ?item ?title ?parent WHERE {{
          ?item wdt:{property_id} {json.dumps(identifier)}.
          ?article schema:about ?item;
                   schema:isPartOf <https://en.wikipedia.org/>;
                   schema:name ?title.
          OPTIONAL {{ ?item wdt:P361 ?parent. }}
        }}
    """
    response = await client.get(
        WIKIDATA_ENDPOINT,
        params={"query": query, "timeout": "5s"},
        headers={"Accept": "application/sparql-results+json"},
    )
    response.raise_for_status()
    matches = response.json()["results"]["bindings"]
    titles = {match["item"]["value"]: match["title"]["value"] for match in matches}
    # When a component and its parent share the identifier, use the parent mission.
    components = {
        match["item"]["value"] for match in matches
        if match.get("parent", {}).get("value") in titles
    }
    candidates = {title for item, title in titles.items() if item not in components}
    return next(iter(candidates)) if len(candidates) == 1 else None


async def _fetch_summary(norad_id: int | None, cospar_id: str | None) -> dict:
    async with httpx.AsyncClient(timeout=7, headers={"User-Agent": USER_AGENT}) as client:
        title = await _find_title(client, "P377", f"{norad_id:05d}") if norad_id is not None else None
        if title is None and cospar_id:
            title = await _find_title(client, "P247", cospar_id)
        if title is not None:
            response = await client.get(
                WIKIPEDIA_ENDPOINT,
                params={
                    "action": "query",
                    "format": "json",
                    "formatversion": 2,
                    "prop": "extracts|pageprops",
                    "ppprop": "disambiguation",
                    "titles": title,
                    "redirects": 1,
                    "exintro": 1,
                    "explaintext": 1,
                    "exchars": 600,
                },
            )
            response.raise_for_status()
            page = response.json()["query"]["pages"][0]
            if "missing" not in page and "disambiguation" not in page.get("pageprops", {}):
                summary = " ".join(page.get("extract", "").split())
                if summary:
                    return {
                        "summary": summary,
                        "source_url": f"https://en.wikipedia.org/?curid={int(page['pageid'])}",
                    }
    return {"summary": None, "source_url": None}


async def get_mission_summary(norad_id: int | None, cospar_id: str | None) -> dict:
    """Wikipedia summary matched by NORAD ID, then COSPAR ID. Spacecraft beyond Earth orbit pass only a COSPAR ID."""
    if norad_id is None and not cospar_id:
        return {"summary": None, "source_url": None}
    key = (norad_id, cospar_id)
    cache_path = CACHE_DIR / f"{norad_id if norad_id is not None else 'cospar'}-{cospar_id or 'unknown'}.json"
    now = datetime.now(timezone.utc)
    lock_index = norad_id if norad_id is not None else sum(map(ord, cospar_id or ""))
    async with _lookup_locks[lock_index % len(_lookup_locks)]:
        entry = _cache.get(key)
        if entry is None:
            entry = read_cache(cache_path)
            if entry is not None:
                _cache[key] = entry
        if entry is not None and (now - entry[0]).total_seconds() < (
            SUMMARY_TTL if entry[1]["summary"] else MISSING_TTL
        ):
            _cache.move_to_end(key)
            return entry[1]

        try:
            result = await _fetch_summary(norad_id, cospar_id)
            source_health.ok("wikipedia")
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
            source_health.failed("wikipedia", source_health.describe(exc))
            if entry:
                _cache[key] = entry
                _cache.move_to_end(key)
                return entry[1]
            raise

        _cache[key] = (now, result)
        _cache.move_to_end(key)
        if len(_cache) > CACHE_SIZE:
            _cache.popitem(last=False)
        write_cache(cache_path, now, result)
        return result
