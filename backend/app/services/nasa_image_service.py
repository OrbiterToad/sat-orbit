import asyncio
from datetime import datetime, timedelta, timezone

import httpx

NASA_IMAGES_API = "https://images-api.nasa.gov/search"
CACHE_TTL = timedelta(hours=24)
TITLE_QUERIES = {
    25544: "International Space Station (ISS)",
    33591: "NOAA 19",
    49260: "Landsat 9",
    25994: "NASA Terra Satellite",
    32783: "Cartosat 2A",
}
_cache: dict[int, tuple[datetime, dict]] = {}
_locks: dict[int, asyncio.Lock] = {}


async def get_spacecraft_image(norad_id: int, satellite_name: str) -> dict:
    now = datetime.now(timezone.utc)
    cached = _cache.get(norad_id)
    if cached and now - cached[0] < CACHE_TTL:
        return cached[1]

    lock = _locks.setdefault(norad_id, asyncio.Lock())
    async with lock:
        cached = _cache.get(norad_id)
        if cached and now - cached[0] < CACHE_TTL:
            return cached[1]

        title_query = TITLE_QUERIES.get(norad_id, satellite_name.strip())
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
            response = await client.get(
                NASA_IMAGES_API,
                params={"title": title_query, "media_type": "image", "page_size": 20},
            )
            response.raise_for_status()
            payload = response.json()

        item = None
        for candidate in payload.get("collection", {}).get("items", []):
            data = (candidate.get("data") or [{}])[0]
            title = data.get("title", "")
            links = candidate.get("links") or []
            preview = next((link.get("href") for link in links if link.get("rel") == "preview"), None)
            if preview and preview.startswith("https://images-assets.nasa.gov/") and title:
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
                break

        result = item or {
            "available": False,
            "source": "NASA Image and Video Library",
            "source_url": "https://images.nasa.gov/",
            "message": "No directly matched NASA spacecraft image was found for this satellite.",
        }
        _cache[norad_id] = (now, result)
        return result
