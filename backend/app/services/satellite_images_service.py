import asyncio
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

import httpx

from app.services import source_health
from app.services.cache_store import read_cache, write_cache
from app.services.gibs_service import get_gibs_imagery

NASA_IMAGES_API = "https://images-api.nasa.gov/search"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
CACHE_DIR = Path(os.getenv("DATA_DIR", "/data")) / "satellite_images"
CACHE_TTL = timedelta(hours=24)
PHOTO_LIMIT = 8
MAX_SAME_TITLE = 2
# Wikimedia asks API clients to say who they are and how to reach them, and rate-limits vague agents.
USER_AGENT = "sat-orbit/0.1 (https://github.com/OrbiterToad/sat-orbit)"
ALIASES = {
    25544: ("International Space Station", "ISS"),
    25994: ("Terra", "EOS AM-1"),
    32783: ("Cartosat 2A", "Cartosat-2A"),
}
NON_PHOTO = re.compile(r"\b(?:illustration|rendering|artist(?:.?s)? (?:concept|impression)|animation|diagram|mockup|scale model|infographic|logo|patch)\b", re.I)
LAUNCH = re.compile(r"\b(?:launch(?:es|ed|ing)?|liftoff|rocket|booster|launchpad|launch pad|fairing)\b", re.I)
OTHER_CRAFT = re.compile(r"\b(?:space shuttle|shuttle orbiter|soyuz spacecraft|dragon capsule|progress spacecraft|cygnus spacecraft)\b", re.I)
OTHER_SUBJECT = re.compile(r"\b(?:crew portrait|astronaut portrait|astronauts? (?:inside|aboard)|spacewalk|extravehicular activity|e v a|earth (?:view|image|photo)|view from|as seen from|captured by|acquired by|taken by|taken from)\b", re.I)
# Titles of events about a mission rather than pictures of the craft ("Apollo 11 50th Anniversary Celebration").
EVENT_TITLE = re.compile(r"\b(?:anniversary|celebration|ceremony|exhibit|exhibition|press conference|briefing)\b", re.I)
MISSION_TERMS = re.compile(r"\b(?:earth|ocean|land|cloud|view from|photographed|photography|captured|taken from|observation|image of|photo of)\b", re.I)

_cache: dict[tuple[int, str, str, str], tuple[datetime, dict]] = {}
_locks: dict[tuple[int, str, str, str], asyncio.Lock] = {}


def _normalize(value: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", value.casefold()))


def _aliases(norad_id: int, name: str) -> tuple[str, ...]:
    configured = ALIASES.get(norad_id, ())
    cleaned = re.sub(r"\s*\([^)]*\)\s*$", "", name).strip()
    return tuple(dict.fromkeys(value for value in (*configured, cleaned) if value))


def site_aliases(name: str) -> tuple[str, ...]:
    """Search names for a landing site such as "Perseverance and Ingenuity" or "Odysseus (IM-1)". A name in
    brackets comes first, since names like "Odysseus" or "Athena" also match moons and craters; then each craft
    on its own. The first one is the search query."""
    cleaned = name.replace("\u2019", "'").strip()
    bracketed = re.findall(r"\(([^)]*)\)", cleaned)
    base = re.sub(r"\s*\([^)]*\)", "", cleaned).strip()
    parts = [part.strip() for part in re.split(r"\s+and\s+", base) if part.strip()]
    return tuple(dict.fromkeys(value for value in (*bracketed, *parts) if value))


def _has_identity(text: str, aliases: tuple[str, ...]) -> bool:
    normalized = _normalize(text)
    return any(_normalize(alias) and f" {_normalize(alias)} " in f" {normalized} " for alias in aliases)


def _photo_candidate(item: dict, aliases: tuple[str, ...], source: str) -> dict | None:
    data = (item.get("data") or [{}])[0]
    title = data.get("title") or ""
    description = data.get("description") or data.get("description_508") or ""
    combined = f"{title} {description}"
    if not _has_identity(combined, aliases) or NON_PHOTO.search(combined) or LAUNCH.search(title) or EVENT_TITLE.search(title):
        return None
    if OTHER_CRAFT.search(combined) or OTHER_SUBJECT.search(combined):
        return None
    if not _has_identity(title, aliases) and not re.search(r"\b(?:photo|photograph|pictured|view of|image of)\b", title, re.I):
        return None
    links = item.get("links") or []
    image_url = next((link.get("href") for link in links if link.get("rel") == "preview"), None)
    if not image_url or not image_url.startswith("https://images-assets.nasa.gov/"):
        return None
    nasa_id = data.get("nasa_id", "")
    return {
        "title": title,
        "image_url": image_url,
        "source": "NASA Image and Video Library",
        "source_url": f"https://images.nasa.gov/details/{nasa_id}" if nasa_id else "https://images.nasa.gov/",
        "date_created": data.get("date_created"),
        "credit": data.get("center") or "NASA",
        "category": "spacecraft",
    }


def _commons_candidate(page: dict, aliases: tuple[str, ...]) -> dict | None:
    title = page.get("title") or ""
    imageinfo = (page.get("imageinfo") or [{}])[0]
    metadata = imageinfo.get("extmetadata") or {}
    description = " ".join(str(metadata.get(key, {}).get("value", "")) for key in ("ImageDescription", "ObjectName"))
    combined = f"{title} {description}"
    if not _has_identity(combined, aliases) or NON_PHOTO.search(combined) or LAUNCH.search(title) or EVENT_TITLE.search(title) or OTHER_CRAFT.search(combined) or OTHER_SUBJECT.search(combined):
        return None
    if not _has_identity(title, aliases) and not re.search(r"\b(?:photo|photograph|pictured|view of|image of)\b", title, re.I):
        return None
    image_url = imageinfo.get("thumburl") or imageinfo.get("url")
    if not image_url or not image_url.startswith("https://upload.wikimedia.org/"):
        return None
    artist = metadata.get("Artist", {}).get("value", "")
    license_name = metadata.get("LicenseShortName", {}).get("value", "")
    attribution = " · ".join(part for part in (artist, license_name) if part)
    return {
        "title": re.sub(r"^File:", "", title),
        "image_url": image_url,
        "source": "Wikimedia Commons",
        "source_url": imageinfo.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/{quote(title.replace(' ', '_'))}",
        "date_created": metadata.get("DateTimeOriginal", {}).get("value") or None,
        "credit": re.sub(r"<[^>]+>", "", attribution) or "Wikimedia Commons",
        "category": "spacecraft",
    }


async def _load_cached(key: tuple[int, str, str, str], fetch) -> dict:
    norad_id, source, category, name_key = key
    now = datetime.now(timezone.utc)
    path = CACHE_DIR / str(norad_id) / f"{source}-{category}-{name_key}.json"
    cached = _cache.get(key) or read_cache(path)
    if cached:
        _cache[key] = cached
        if now - cached[0] < CACHE_TTL:
            return cached[1]

    lock = _locks.setdefault(key, asyncio.Lock())
    async with lock:
        cached = _cache.get(key) or read_cache(path)
        if cached:
            _cache[key] = cached
            if now - cached[0] < CACHE_TTL:
                return cached[1]
        health_key = "nasa_images" if category == "nasa-photos" else "commons"
        try:
            result = await fetch()
            source_health.ok(health_key)
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            source_health.failed(health_key, source_health.describe(exc))
            if cached:
                return cached[1]
            raise
        _cache[key] = (now, result)
        write_cache(path, now, result)
        return result


async def _fetch_nasa_photos(aliases: tuple[str, ...]) -> dict:
    query = aliases[0]
    async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
        response = await client.get(NASA_IMAGES_API, params={"q": query, "media_type": "image", "page_size": 50})
        response.raise_for_status()
        payload = response.json()
    results = []
    mission_results = []
    seen = set()
    mission_seen = set()
    for item in payload.get("collection", {}).get("items", []):
        photo = _photo_candidate(item, aliases, "NASA")
        if photo and photo["image_url"] not in seen:
            results.append(photo)
            seen.add(photo["image_url"])
        mission_photo = None if photo else _mission_candidate(item, aliases)
        if mission_photo and mission_photo["image_url"] not in mission_seen:
            mission_results.append(mission_photo)
            mission_seen.add(mission_photo["image_url"])
    return {
        "results": results[:PHOTO_LIMIT],
        "mission_fallback": mission_results[:PHOTO_LIMIT],
        "message": None if results else "No verified spacecraft photos were found in NASA's image library.",
    }


async def _fetch_commons_photos(aliases: tuple[str, ...]) -> dict:
    async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
        response = await client.get(COMMONS_API, params={
            "action": "query", "generator": "search", "gsrsearch": f'"{aliases[0]}"',
            "gsrnamespace": 6, "gsrlimit": 40, "prop": "imageinfo",
            "iiprop": "url|extmetadata", "iiurlwidth": 1000, "format": "json",
        }, headers={"User-Agent": USER_AGENT})
        response.raise_for_status()
        payload = response.json()
    pages = (payload.get("query") or {}).get("pages") or {}
    results = []
    seen = set()
    for page in pages.values():
        photo = _commons_candidate(page, aliases)
        if photo and photo["image_url"] not in seen:
            results.append(photo)
            seen.add(photo["image_url"])
    return {"results": results[:PHOTO_LIMIT], "message": None if results else "No verified spacecraft photos were found in Wikimedia Commons."}


def _mission_candidate(item: dict, aliases: tuple[str, ...]) -> dict | None:
    data = (item.get("data") or [{}])[0]
    title = data.get("title") or ""
    description = data.get("description") or data.get("description_508") or ""
    combined = f"{title} {description}"
    if not _has_identity(combined, aliases) or NON_PHOTO.search(title) or LAUNCH.search(title):
        return None
    if not MISSION_TERMS.search(combined):
        return None
    links = item.get("links") or []
    preview = next((link.get("href") for link in links if link.get("rel") == "preview"), None)
    nasa_id = data.get("nasa_id", "")
    if not preview or not preview.startswith("https://images-assets.nasa.gov/"):
        return None
    return {
        "title": title, "image_url": preview,
        "source": "NASA Image and Video Library",
        "source_url": f"https://images.nasa.gov/details/{nasa_id}" if nasa_id else "https://images.nasa.gov/",
        "date_created": data.get("date_created"), "credit": data.get("center") or "NASA",
        "category": "mission_related",
        "note": "Mission-related imagery. Available metadata does not confirm that this image was captured by the satellite itself.",
    }


async def get_satellite_images(
    norad_id: int, satellite_name: str, source: str = "auto", requested_at: datetime | None = None, direct_imagery: bool = True,
    aliases: tuple[str, ...] | None = None,
) -> dict:
    """Photos of a spacecraft and imagery it captured. Spacecraft beyond Earth orbit pass their Horizons ID with
    source "horizons" and `direct_imagery=False`, since NASA GIBS only holds Earth-observation products.
    `incomplete` is true when a source failed to answer.
    Landing sites pass source "site" and their own search names in `aliases`."""
    aliases = aliases or _aliases(norad_id, satellite_name)
    name_key = re.sub(r"[^a-z0-9]+", "-", _normalize(satellite_name)).strip("-")[:48] or "unknown"
    photo_calls = (
        _load_cached((norad_id, source, "nasa-photos", name_key), lambda: _fetch_nasa_photos(aliases)),
        _load_cached((norad_id, source, "commons-photos", name_key), lambda: _fetch_commons_photos(aliases)),
    )
    photo_responses = await asyncio.gather(*photo_calls, return_exceptions=True)
    photos = []
    mission_photos = []
    errors = []
    seen = set()
    # NASA files whole series under one caption (every Hubble result was "History of Hubble Space
    # Telescope (HST)"), so keep at most two photos with the same title.
    titles: dict[str, int] = {}
    for result in photo_responses:
        if isinstance(result, Exception):
            errors.append(str(result))
            continue
        mission_photos.extend(result.get("mission_fallback", []))
        for photo in result["results"]:
            title = _normalize(photo.get("title") or "")
            if photo["image_url"] in seen or titles.get(title, 0) >= MAX_SAME_TITLE:
                continue
            photos.append(photo)
            seen.add(photo["image_url"])
            titles[title] = titles.get(title, 0) + 1

    photos_failed = len(errors) == len(photo_responses)
    if not direct_imagery:
        direct_result = {"available": False, "message": "NASA GIBS only holds Earth imagery, so this spacecraft has no direct imagery there."}
    else:
        try:
            direct_result = await get_gibs_imagery(norad_id, requested_at)
        except (httpx.HTTPError, ValueError) as exc:
            errors.append(str(exc))
            direct_result = {"available": False, "message": "Direct satellite imagery is temporarily unavailable."}

    direct_products = []
    if direct_result.get("available") and direct_result.get("image_url"):
        direct_products = [{**direct_result, "category": "direct_platform"}]

    fallback_results = []
    fallback_seen = set()
    for photo in mission_photos:
        if photo["image_url"] not in fallback_seen:
            fallback_results.append(photo)
            fallback_seen.add(photo["image_url"])

    return {
        "spacecraft_photos": {
            "available": bool(photos), "results": photos[:PHOTO_LIMIT],
            "message": None if photos else (
                "NASA and Wikimedia Commons are temporarily unavailable."
                if photos_failed
                else "No verified photos of this spacecraft were found."
            ),
            "sources": ["NASA Image and Video Library", "Wikimedia Commons"],
        },
        "satellite_imagery": {
            "direct_products": direct_products,
            "mission_fallback": [] if direct_products else fallback_results[:PHOTO_LIMIT],
            "message": direct_result.get("message") if not direct_products else None,
            "fallback_message": None if fallback_results else "No mission-related images were found in NASA's image library.",
        },
        # A source failed, so the route tells browsers not to cache this answer (and removes the flag).
        "incomplete": bool(errors),
    }
