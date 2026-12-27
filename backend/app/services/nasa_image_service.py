import asyncio
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

from app.services import source_health
from app.services.cache_store import read_cache, write_cache

NASA_IMAGES_API = "https://images-api.nasa.gov/search"
CACHE_TTL = timedelta(hours=24)
CACHE_DIR = Path(os.getenv("DATA_DIR", "/data")) / "nasa_images"
TITLE_QUERIES = {
    25544: "International Space Station",
    33591: "NOAA 19",
    49260: "Landsat 9",
    25994: "Terra satellite",
    32783: "Cartosat 2A",
}
IDENTITY_ALIASES = {
    25544: ("International Space Station", "ISS"),
    25994: ("Terra", "EOS AM-1"),
}
NON_PHOTO = re.compile(r"\b(?:illustration|illustrated|rendering|artist s (?:concept|impression)|animation|diagram|mockup|scale model|infographic)\b")
LAUNCH_SUBJECT = re.compile(r"\b(?:launch(?:es|ed|ing)?|liftoff|lift off|rocket|booster|launchpad|launch pad|fairing)\b")
OTHER_SUBJECT = re.compile(r"\b(?:crew|astronauts?|spacewalk|earth imagery|earth observation image|captured by|acquired by|taken by|view from|as seen from|docking|undocking|press conference|briefing)\b")
SPACECRAFT_VIEW = re.compile(r"\b(?:spacecraft|satellite|space station|in orbit|clean room|cleanroom|payload)\b")
PHOTO_VIEW = re.compile(r"\b(?:pictured|photographed|seen here|shown here|view of|photo of|photograph of|image of)\b")
_cache: dict[int, tuple[datetime, dict]] = {}
_locks: dict[int, asyncio.Lock] = {}


def _words(value: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", value.casefold()))


def _photo_score(data: dict, aliases: tuple[str, ...]) -> int:
    title = _words(data.get("title") or "")
    description = _words(data.get("description") or data.get("description_508") or "")
    names = [re.escape(_words(alias)) for alias in aliases if _words(alias)]
    if not names:
        return 0
    identity = r"\b(?:" + "|".join(names) + r")\b"
    if not re.search(identity, title) or NON_PHOTO.search(title):
        return 0
    if LAUNCH_SUBJECT.search(title) or OTHER_SUBJECT.search(title):
        return 0
    # Reject imagery credited to the satellite and require evidence that the
    # caption describes a photo of the named spacecraft itself.
    if re.search(r"\b(?:captured|acquired|taken|collected) (?:by|from) (?:the )?" + identity, description):
        return 0
    if NON_PHOTO.search(" ".join(description.split()[:30])):
        return 0
    if re.search(r"\b(?:view of|photo of|photograph of|image of) (?:the )?" + identity, title):
        return 3
    if re.search(identity + r"(?: (?:spacecraft|satellite|space station))? (?:is |was )?(?:pictured|photographed|seen|shown)\b", description):
        return 3
    if SPACECRAFT_VIEW.search(title) and PHOTO_VIEW.search(description) and re.search(identity, description):
        return 2
    return 0


async def get_spacecraft_image(norad_id: int, satellite_name: str) -> dict:
    now = datetime.now(timezone.utc)
    cached = _cache.get(norad_id)
    if cached is None:
        cached = read_cache(CACHE_DIR / f"{norad_id}.json")
        if cached is not None:
            _cache[norad_id] = cached
    if cached and now - cached[0] < CACHE_TTL:
        return cached[1]

    lock = _locks.setdefault(norad_id, asyncio.Lock())
    async with lock:
        cached = _cache.get(norad_id)
        if cached is None:
            cached = read_cache(CACHE_DIR / f"{norad_id}.json")
            if cached is not None:
                _cache[norad_id] = cached
        if cached and now - cached[0] < CACHE_TTL:
            return cached[1]

        title_query = TITLE_QUERIES.get(norad_id, satellite_name.strip())
        aliases = IDENTITY_ALIASES.get(norad_id, (title_query, satellite_name.strip()))
        try:
            async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
                response = await client.get(
                    NASA_IMAGES_API,
                    params={"title": title_query, "media_type": "image", "page_size": 20},
                )
                response.raise_for_status()
                payload = response.json()
                if not isinstance(payload, dict):
                    raise ValueError("NASA's image library sent an unreadable reply.")
            source_health.ok("nasa_images")
        except (httpx.HTTPError, ValueError) as exc:
            source_health.failed("nasa_images", source_health.describe(exc))
            if cached:
                _cache[norad_id] = cached
                return cached[1]
            raise

        item = None
        best_score = 0
        for candidate in payload.get("collection", {}).get("items", []):
            data = (candidate.get("data") or [{}])[0]
            title = data.get("title", "")
            links = candidate.get("links") or []
            preview = next((link.get("href") for link in links if link.get("rel") == "preview"), None)
            score = _photo_score(data, aliases)
            if preview and preview.startswith("https://images-assets.nasa.gov/") and score > best_score:
                best_score = score
                item = {
                    "available": True,
                    "source": "NASA Image and Video Library",
                    "source_url": f"https://images.nasa.gov/details/{data.get('nasa_id', '')}",
                    "nasa_id": data.get("nasa_id"),
                    "title": title,
                    "date_created": data.get("date_created"),
                    "image_url": preview,
                    "credit": data.get("center") or "NASA",
                }

        result = item or {
            "available": False,
            "source": "NASA Image and Video Library",
            "source_url": "https://images.nasa.gov/",
            "message": "No suitable photo of this satellite was found in the NASA Image and Video Library.",
        }
        _cache[norad_id] = (now, result)
        write_cache(CACHE_DIR / f"{norad_id}.json", now, result)
        return result
