import asyncio
import os
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
import xml.etree.ElementTree as ET

import httpx

from app.services.cache_store import read_cache, write_cache

WMTS_BASE = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0"
# The preview is a 2:1 picture of the whole Earth, so ask in geographic (EPSG:4326) coordinates, which are 2:1 too.
# The square Web Mercator (EPSG:3857) world squeezed into 640×320 came out stretched to twice its width.
WMS_BASE = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi"
CACHE_SECONDS = 6 * 60 * 60
CACHE_DIR = Path(os.getenv("DATA_DIR", "/data")) / "gibs"
LAYERS = {
    25994: {
        "layer": "MODIS_Terra_CorrectedReflectance_TrueColor",
        "tile_matrix_set": "GoogleMapsCompatible_Level9",
        "platform": "Terra / MODIS",
        "title": "Corrected Reflectance (True Color)",
    },
    49260: {
        "layer": "HLS_L30_Nadir_BRDF_Adjusted_Reflectance",
        "tile_matrix_set": "GoogleMapsCompatible_Level12",
        "platform": "Landsat 8/9 OLI (HLS L30)",
        "title": "Nadir BRDF-Adjusted Reflectance",
    },
}
_cache: dict[tuple[int, date], tuple[datetime, dict]] = {}
_locks: dict[tuple[int, date], asyncio.Lock] = {}


def _empty(norad_id: int, message: str, requested_date: date) -> dict:
    return {
        "available": False,
        "norad_id": norad_id,
        "source": "NASA GIBS",
        "requested_date": requested_date.isoformat(),
        "message": message,
        "note": "GIBS provides mapped Earth-observation products, not a general catalogue of spacecraft camera photos.",
    }


async def get_gibs_imagery(norad_id: int, requested_at: datetime | None = None) -> dict:
    mapping = LAYERS.get(norad_id)
    now = datetime.now(timezone.utc)
    requested_date = requested_at.date() if requested_at else now.date()
    requested_date = min(requested_date, now.date())
    if not mapping:
        return _empty(norad_id, "No directly relevant NASA GIBS browse layer is mapped to this satellite.", requested_date)

    cache_key = (norad_id, requested_date)
    cache_path = CACHE_DIR / str(norad_id) / f"{requested_date.isoformat()}.json"
    cached = _cache.get(cache_key)
    if cached is None:
        cached = read_cache(cache_path)
        if cached is not None:
            _cache[cache_key] = cached
    if cached and (now - cached[0]).total_seconds() < CACHE_SECONDS:
        return cached[1]

    lock = _locks.setdefault(cache_key, asyncio.Lock())
    async with lock:
        cached = _cache.get(cache_key)
        if cached is None:
            cached = read_cache(cache_path)
            if cached is not None:
                _cache[cache_key] = cached
        if cached and (now - cached[0]).total_seconds() < CACHE_SECONDS:
            return cached[1]

        domain_url = f"{WMTS_BASE}/{mapping['layer']}/default/{mapping['tile_matrix_set']}/all/--{requested_date.isoformat()}.xml"
        try:
            async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
                response = await client.get(domain_url)
                response.raise_for_status()
            root = ET.fromstring(response.content)
        except (httpx.HTTPError, ET.ParseError) as exc:
            if cached:
                _cache[cache_key] = cached
                return cached[1]
            if isinstance(exc, ET.ParseError):  # not a ValueError, so callers would miss it
                raise ValueError("NASA GIBS sent an unreadable reply.") from exc
            raise
        dates: list[date] = []
        for element in root.iter():
            if element.tag.endswith("Domain") and element.text:
                for interval in element.text.split(","):
                    parts = interval.strip().split("/")
                    if len(parts) < 2:
                        continue
                    try:
                        start, end = date.fromisoformat(parts[0]), date.fromisoformat(parts[1])
                    except ValueError:
                        continue
                    if start <= requested_date:
                        dates.append(min(end, requested_date))
        if not dates:
            result = _empty(norad_id, "NASA GIBS has no imagery available on or before the selected date.", requested_date)
        else:
            imagery_date = max(dates)
            params = {
                "SERVICE": "WMS",
                "VERSION": "1.1.1",
                "REQUEST": "GetMap",
                "LAYERS": mapping["layer"],
                "STYLES": "",
                "SRS": "EPSG:4326",
                "BBOX": "-180,-90,180,90",
                "WIDTH": "640",
                "HEIGHT": "320",
                "FORMAT": "image/png",
                "TRANSPARENT": "false",
                "TIME": imagery_date.isoformat(),
            }
            result = {
                "available": True,
                "norad_id": norad_id,
                "source": "NASA Global Imagery Browse Services (GIBS)",
                "source_url": "https://gibs.earthdata.nasa.gov/",
                "layer_id": mapping["layer"],
                "platform": mapping["platform"],
                "title": mapping["title"],
                "imagery_date": imagery_date.isoformat(),
                "requested_date": requested_date.isoformat(),
                "image_url": f"{WMS_BASE}?{urlencode(params)}",
                "note": "Earth-observation visualization associated with this platform; it is not a photograph of the spacecraft or a frame from its current pass. Blank areas indicate locations without a valid observation in this product.",
            }
        _cache[cache_key] = (now, result)
        write_cache(cache_path, now, result)
        return result
