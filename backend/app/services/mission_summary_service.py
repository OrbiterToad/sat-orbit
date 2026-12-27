import asyncio
import json
from collections import OrderedDict
import os
import re
from datetime import datetime, timezone
from pathlib import Path

import httpx

from app.services import source_health
from app.services.cache_store import read_cache, write_cache

WIKIDATA_ENDPOINT = "https://query-next.wikidata.org/sparql"
WIKIPEDIA_ENDPOINT = "https://en.wikipedia.org/w/api.php"
USER_AGENT = "sat-orbit/0.1 (https://github.com/OrbiterToad/sat-orbit)"
CACHE_SIZE = 1024
# English Wikipedia articles of far spacecraft that Wikidata can't match by COSPAR ID: the article covers a mission of
# several craft, or the ID is missing. Keyed by JPL Horizons ID.
FAR_ARTICLES = {
    -9: "ESCAPADE", -10: "ESCAPADE", -37: "Hayabusa2", -43: "Interstellar Mapping and Acceleration Probe",
    -121: "BepiColombo", -192: "THEMIS", -193: "THEMIS", -234: "STEREO", -70007: "BioSentinel",
}
SUMMARY_TTL = 7 * 24 * 3600
MISSING_TTL = 12 * 3600
CACHE_DIR = Path(os.getenv("DATA_DIR", "/data")) / "mission_summaries"

_cache: OrderedDict[tuple[int | None, str | None], tuple[datetime, dict]] = OrderedDict()
_lookup_locks = tuple(asyncio.Lock() for _ in range(16))


async def _find_title(client: httpx.AsyncClient, property_id: str, identifier: str) -> tuple[str, str] | None:
    """The Wikidata item and English Wikipedia title for an identifier, or None unless exactly one article fits."""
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
    candidates = {title: item.rsplit("/", 1)[-1] for item, title in titles.items() if item not in components}
    if len(candidates) != 1:
        return None
    title, item = next(iter(candidates.items()))
    return item, title


async def _fetch_summary(norad_id: int | None, cospar_id: str | None, article: str | None = None) -> dict:
    async with httpx.AsyncClient(timeout=7, headers={"User-Agent": USER_AGENT}) as client:
        match = (None, article) if article else None
        if match is None and norad_id is not None:
            match = await _find_title(client, "P377", f"{norad_id:05d}")
        if match is None and cospar_id:
            match = await _find_title(client, "P247", cospar_id)
        if match is not None:
            item, title = match
            response = await client.get(
                WIKIPEDIA_ENDPOINT,
                params={
                    "action": "query",
                    "format": "json",
                    "formatversion": 2,
                    "prop": "extracts|pageprops",
                    "ppprop": "disambiguation|wikibase_item",
                    "titles": title,
                    "redirects": 1,
                    "exintro": 1,
                    "explaintext": 1,
                    "exchars": 600,
                },
            )
            response.raise_for_status()
            payload = response.json()["query"]
            page = payload["pages"][0]
            props = page.get("pageprops", {})
            # A satellite without an article of its own is often a redirect to its operator, series or a general
            # topic (Amazonas 3 leads to Hispasat). That page belongs to another Wikidata item, so it isn't shown.
            elsewhere = "redirects" in payload and item is not None and props.get("wikibase_item") != item
            if "missing" not in page and "disambiguation" not in props and not elsewhere:
                summary = " ".join(page.get("extract", "").split())
                if summary:
                    return {
                        "summary": summary,
                        "source_url": f"https://en.wikipedia.org/?curid={int(page['pageid'])}",
                    }
    return {"summary": None, "source_url": None}


async def get_mission_summary(norad_id: int | None, cospar_id: str | None, article: str | None = None) -> dict:
    """Wikipedia summary matched by NORAD ID, then COSPAR ID. Spacecraft beyond Earth orbit pass only a COSPAR ID,
    or the title of their `article` where Wikidata has no match (see FAR_ARTICLES)."""
    if norad_id is None and not cospar_id and not article:
        return {"summary": None, "source_url": None}
    name = article or cospar_id
    key = (norad_id, name)
    file_name = re.sub(r"[^\w-]+", "_", name or "unknown")
    # "v2": answers saved before redirects were checked could be about another subject.
    cache_path = CACHE_DIR / f"v2-{norad_id if norad_id is not None else 'cospar'}-{file_name}.json"
    now = datetime.now(timezone.utc)
    lock_index = norad_id if norad_id is not None else sum(map(ord, name or ""))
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
            result = await _fetch_summary(norad_id, cospar_id, article)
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
