import asyncio
import html
import os
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote, urlsplit

import httpx

from app.services import image_links, source_health, spacecraft_build
from app.services.cache_store import read_cache, write_cache
from app.services.gibs_service import get_gibs_imagery
from app.services.image_families import Family, family_for

NASA_IMAGES_API = "https://images-api.nasa.gov/search"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
# Wikimedia serves previews from thumb.wikimedia.org (since late 2026) and originals from upload.wikimedia.org.
COMMONS_IMAGE_HOSTS = {"upload.wikimedia.org", "thumb.wikimedia.org"}
# One of the preview widths Wikimedia keeps ready; other widths are rounded up.
COMMONS_PREVIEW_WIDTH = 960
# Pauses before asking a busy Commons again.
COMMONS_RETRY_SECONDS = (1.0, 3.0)
# Wikimedia usually asks for about 6 seconds; a visitor shouldn't wait much longer than that.
COMMONS_LONGEST_PAUSE_SECONDS = 10
# Render's address is shared with other sites, so a very long pause may not even be about us.
COMMONS_LONGEST_QUIET_SECONDS = 60
COMMONS_BUSY_CODE = re.compile(r"too-busy|ratelimited|maxlag|readonly|internal_api_error", re.I)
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
    # "CSS" alone finds web style sheets.
    48274: ("Tiangong space station", "Chinese Space Station", "Tianhe core module"),
    53239: ("Wentian", "Tiangong space station"),
    54216: ("Mengtian", "Tiangong space station"),
}
NON_PHOTO = re.compile(r"\b(?:illustration|rendering|artist(?:.?s)? (?:concept|impression)|animation|diagram|mockup|scale model|infographic|logo|patch)\b", re.I)
LAUNCH = re.compile(r"\b(?:launch(?:es|ed|ing)?|liftoff|rocket|booster|launchpad|launch pad|fairing)\b", re.I)
OTHER_CRAFT = re.compile(r"\b(?:space shuttle|shuttle orbiter|soyuz spacecraft|dragon capsule|progress spacecraft|cygnus spacecraft)\b", re.I)
OTHER_SUBJECT = re.compile(r"\b(?:crew portrait|astronaut portrait|astronauts? (?:inside|aboard)|spacewalk|extravehicular activity|e v a|earth (?:view|image|photo)|view from|as seen from|captured by|acquired by|taken by|taken from)\b", re.I)
# Titles of events about a mission rather than pictures of the craft ("Apollo 11 50th Anniversary Celebration").
EVENT_TITLE = re.compile(r"\b(?:anniversary|celebration|ceremony|exhibit|exhibition|press conference|briefing)\b", re.I)
# Files in a craft's own Wikimedia category that don't show it: its logo, launch, or pictures it took.
NOT_THE_CRAFT = re.compile(r"\b(?:logo|patch|emblem|insignia|stamps?|map|coverage|footprint|trajectory|orbit diagram|chart|graph|full.?disk|damage proxy|interior|crew-\d+|astronauts?|crew members?|portraits?|training|cake|debris|agreements?|processing facility|field campaign|data|altitude|ground ?track|spectr\w+|comparison|observations?|views? of|nebula|galaxy|deep field|press conference|falcon (?:9|heavy)|ariane|pslv|mission \(\d+|control (?:room|cent(?:re|er)))\b", re.I)
# "Tianhe before launch" and "TDRS-K satellite before launch" show the craft itself, on the ground.
BEFORE_LAUNCH = re.compile(r"\b(?:before|prior to|prepar\w+ for|pre-?)\s*launch\b", re.I)
ILLUSTRATION = re.compile(r"(?:illustration|render|artist|concept|impression|\bart\b|\bCGI\b|diagram|mock-?up|\bmodel|spacecraft model|\bmaquette|\bvisuali[sz]ation|\.svg$)", re.I)
# Names like "Terra", "Thor 5" or "Galaxy 19" match plenty that never flew, so a name search needs one of these too.
SPACE_CONTEXT = re.compile(r"\b(?:satellites?|spacecraft|space ?(?:station|craft|probe|telescope))\b", re.I)
IMAGE_FILE = re.compile(r"\.(?:jpe?g|png|webp|gif)$", re.I)
MISSION_TERMS = re.compile(r"\b(?:earth|ocean|land|cloud|view from|photographed|photography|captured|taken from|observation|image of|photo of)\b", re.I)

_cache: dict[tuple[int, str, str, str], tuple[datetime, dict]] = {}
_locks: dict[tuple[int, str, str, str], asyncio.Lock] = {}
_commons_turn = asyncio.Lock()
_commons_quiet_until = 0.0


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


def _plain_text(value: str) -> str:
    """Wikimedia's HTML as the text a reader sees: without the machine-readable copies it hides."""
    visible = re.sub(r"<(\w+)[^>]*display:\s*none[^>]*>.*?</\1>", "", str(value), flags=re.I | re.S)
    return " ".join(html.unescape(re.sub(r"<[^>]+>", "", visible)).split())


def _commons_photo(page: dict) -> dict | None:
    """A Wikimedia Commons file as an image result, whatever it shows."""
    title = re.sub(r"^File:", "", page.get("title") or "")
    imageinfo = (page.get("imageinfo") or [{}])[0]
    metadata = imageinfo.get("extmetadata") or {}
    image_url = (imageinfo.get("thumburl") or imageinfo.get("url") or "").split("?")[0]
    address = urlsplit(image_url)
    if not title or address.scheme != "https" or address.hostname not in COMMONS_IMAGE_HOSTS:
        return None
    artist = _plain_text(metadata.get("Artist", {}).get("value", ""))
    license_name = _plain_text(metadata.get("LicenseShortName", {}).get("value", ""))
    attribution = " · ".join(part for part in (artist, license_name) if part)
    return {
        "title": title,
        "image_url": image_url,
        "source": "Wikimedia Commons",
        "source_url": imageinfo.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/File:{quote(title.replace(' ', '_'))}",
        "date_created": _plain_text(metadata.get("DateTimeOriginal", {}).get("value") or "") or None,
        "credit": attribution or "Wikimedia Commons",
        "category": "spacecraft",
        "illustration": bool(ILLUSTRATION.search(title)),
    }


def _commons_candidate(page: dict, aliases: tuple[str, ...]) -> dict | None:
    """A file found by name search, only if its title and caption say it shows the craft."""
    title = page.get("title") or ""
    metadata = ((page.get("imageinfo") or [{}])[0]).get("extmetadata") or {}
    description = " ".join(str(metadata.get(key, {}).get("value", "")) for key in ("ImageDescription", "ObjectName"))
    combined = f"{title} {description}"
    context = f"{combined} {metadata.get('Categories', {}).get('value', '')}"
    if not _has_identity(combined, aliases) or not SPACE_CONTEXT.search(context):
        return None
    if NON_PHOTO.search(combined) or LAUNCH.search(title) or EVENT_TITLE.search(title) or OTHER_CRAFT.search(combined) or OTHER_SUBJECT.search(combined):
        return None
    if not _has_identity(title, aliases) and not re.search(r"\b(?:photo|photograph|pictured|view of|image of)\b", title, re.I):
        return None
    if NOT_THE_CRAFT.search(title):
        return None
    # "Hudson MetOp-B": a picture from the satellite, not of it.
    names = "|".join(re.escape(alias) for alias in aliases)
    if re.search(rf"\b(?:from|by|with|using)\s+(?:the\s+)?(?:\w+\s+)?(?:{names})\b", description, re.I):
        return None
    return _commons_photo(page)


def _names_the_craft(title: str, names: tuple[str, ...]) -> bool:
    """Whether a file name opens with the craft ("The Soyuz MS-29 spacecraft ..."). The categories of well-known
    craft also hold meetings, charts and views from them, which mention the craft later on or not at all."""
    words = [word for word in _normalize(title).split() if word not in ("the", "a", "an")]
    heads = {tokens[0] for name in names if (tokens := _normalize(name).split()) and len(tokens[0]) > 2}
    return bool(words) and words[0] in heads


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
        # Wikidata only points at Commons files, so it has no row of its own on the data health card.
        health_key = {"nasa-photos": "nasa_images", "wikidata": None}.get(category, "commons")
        try:
            result = await fetch()
            if health_key:
                source_health.ok(health_key)
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            if health_key:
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


class CommonsBusy(ValueError):
    """Commons answered that it is overloaded or that we ask too often; the same request works a little later."""

    visitor_reason = "Too busy to answer"


async def _ask_commons(params: dict) -> dict:
    """One Commons API request. Only one runs at a time, and a "too busy" answer is tried again after a pause.

    An Images tab needs up to four lookups. Sent all at once, Wikimedia turned some of them away, and the
    photo list stayed incomplete.
    """
    global _commons_quiet_until
    for pause in (*COMMONS_RETRY_SECONDS, None):
        async with _commons_turn:
            # A pause Wikimedia asked for holds for every lookup, not only the one that was turned away.
            wait = _commons_quiet_until - time.monotonic()
            if wait > COMMONS_LONGEST_PAUSE_SECONDS:
                break
            if wait > 0:
                await asyncio.sleep(wait)
            async with httpx.AsyncClient(timeout=10, follow_redirects=True) as client:
                response = await client.get(COMMONS_API, params=params, headers={"User-Agent": USER_AGENT})
            if response.status_code != 429 and response.status_code < 500:
                response.raise_for_status()
                payload = response.json()
                if "error" not in payload:
                    return payload
                code = str(payload["error"].get("code"))
                if not COMMONS_BUSY_CODE.search(code):
                    raise ValueError(f"Wikimedia Commons answered: {code}")
            asked = response.headers.get("retry-after", "")
            _commons_quiet_until = time.monotonic() + max(pause or 0, min(COMMONS_LONGEST_QUIET_SECONDS, int(asked)) if asked.isdigit() else 0)
    raise CommonsBusy("Wikimedia Commons is too busy.")


async def _commons_pages(query: dict) -> list[dict]:
    """Files from the Commons API with their preview, caption and licence, in the API's order."""
    payload = await _ask_commons({
        "action": "query", "prop": "imageinfo", "iiprop": "url|extmetadata",
        "iiurlwidth": COMMONS_PREVIEW_WIDTH, "format": "json", **query,
    })
    pages = list(((payload.get("query") or {}).get("pages") or {}).values())
    return sorted(pages, key=lambda page: page.get("index", 0))


async def _fetch_commons_photos(aliases: tuple[str, ...]) -> dict:
    pages = await _commons_pages({"generator": "search", "gsrsearch": f'"{aliases[0]}"', "gsrnamespace": 6, "gsrlimit": 40})
    return {"results": _unique([_commons_candidate(page, aliases) for page in pages])[:PHOTO_LIMIT]}


async def _fetch_commons_files(files: tuple[str, ...]) -> dict:
    """Hand-picked files by title, in the order given. Files deleted from Commons are left out."""
    pages = await _commons_pages({"titles": "|".join(f"File:{name}" for name in files)})
    order = {name: index for index, name in enumerate(files)}
    photos = _unique([_commons_photo(page) for page in pages])
    return {"results": sorted(photos, key=lambda photo: order.get(photo["title"], len(order)))}


async def _fetch_far_links(cospar_id: str) -> dict:
    """What Wikidata links to a far craft's COSPAR ID. Earth satellites use the weekly file in image_links."""
    async with httpx.AsyncClient(timeout=10, follow_redirects=True) as client:
        found = await image_links.fetch(client, [("craft", None, cospar_id)])
    return found.get("craft", {"files": [], "category": None})


async def _fetch_linked_photos(files: tuple[str, ...], category: str | None, aliases: tuple[str, ...]) -> dict:
    """Photos Wikidata links to the craft: its own picture first, then the rest of its Commons category."""
    pages = []
    if files:
        pages += await _commons_pages({"titles": "|".join(f"File:{name}" for name in files)})
    if category:
        pages += await _commons_pages({"generator": "categorymembers", "gcmtitle": f"Category:{category}", "gcmtype": "file", "gcmlimit": 50})
    results = []
    for page in pages:
        photo = _commons_photo(page)
        if photo is None or NOT_THE_CRAFT.search(photo["title"]) or LAUNCH.search(BEFORE_LAUNCH.sub("", photo["title"])) or EVENT_TITLE.search(photo["title"]) or OTHER_SUBJECT.search(photo["title"]):
            continue
        if photo["title"] not in files and not (
            IMAGE_FILE.search(photo["title"]) and _names_the_craft(photo["title"], (category or "", *aliases))
        ):
            continue
        results.append(photo)
    # The hand-chosen picture leads; after it, real photos come before drawings.
    results = sorted(_unique(results), key=lambda photo: (photo["title"] not in files, photo["illustration"]))
    return {"results": results[:PHOTO_LIMIT]}


def _unique(photos: list[dict | None]) -> list[dict]:
    """Drop empty results and repeats, keeping the first of each image."""
    return list({photo["image_url"]: photo for photo in reversed([photo for photo in photos if photo])}.values())[::-1]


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
    aliases: tuple[str, ...] | None = None, cospar_id: str | None = None,
) -> dict:
    """Photos of a spacecraft and imagery it captured. Spacecraft beyond Earth orbit pass their Horizons ID with
    source "horizons" and `direct_imagery=False`, since NASA GIBS only holds Earth-observation products.
    `incomplete` is true when a source failed to answer.
    Landing sites pass source "site" and their own search names in `aliases`.
    `model_photos` holds pictures of the same model or platform, apart from the craft's own photos."""
    aliases = aliases or _aliases(norad_id, satellite_name)
    name_key = re.sub(r"[^a-z0-9]+", "-", _normalize(satellite_name)).strip("-")[:48] or "unknown"
    earth_satellite = source not in ("horizons", "site")
    family: Family | None = None
    if earth_satellite:
        build = await spacecraft_build.lookup(norad_id)
        family = family_for(satellite_name, (build or {}).get("bus"))

    async def linked_photos() -> dict:
        if earth_satellite:
            link = await image_links.lookup(norad_id)
        elif cospar_id:
            link = await _load_cached((norad_id, source, "wikidata", name_key), lambda: _fetch_far_links(cospar_id))
        else:
            link = None
        if not link or not (link.get("files") or link.get("category")):
            return {"results": []}
        return await _load_cached((norad_id, source, "linked-photos-2", name_key),
                                  lambda: _fetch_linked_photos(tuple(link["files"]), link["category"], aliases))

    async def family_photos() -> dict:
        if family is None:
            return {"results": []}
        # Shared by the whole family, so 60 satellites of one kind cost one request a day.
        family_key = re.sub(r"[^a-z0-9]+", "-", _normalize(family.label)).strip("-")
        return await _load_cached((0, "family", f"{family.kind}-photos", family_key), lambda: _fetch_commons_files(family.files))

    # Linked photos come first: they are tied to the craft's catalogue number, the searches only to its name.
    photo_calls = (
        linked_photos(),
        _load_cached((norad_id, source, "nasa-photos", name_key), lambda: _fetch_nasa_photos(aliases)),
        _load_cached((norad_id, source, "commons-search-2", name_key), lambda: _fetch_commons_photos(aliases)),
        family_photos(),
    )
    *photo_responses, family_response = await asyncio.gather(*photo_calls, return_exceptions=True)
    photos = []
    mission_photos = []
    errors = []
    model_photos = []
    if isinstance(family_response, Exception):
        errors.append(str(family_response))
    else:
        model_photos = family_response["results"]
    # Wikidata gives every GPS IIF satellite the same picture: that one belongs with the model's photos.
    seen = {photo["image_url"] for photo in model_photos}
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

    photos_failed = all(isinstance(result, Exception) for result in photo_responses[1:])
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
        "model_photos": {
            "label": family.label, "kind": family.kind, "note": family.note(), "results": model_photos[:PHOTO_LIMIT],
        } if family and model_photos else None,
        "satellite_imagery": {
            "direct_products": direct_products,
            "mission_fallback": [] if direct_products else fallback_results[:PHOTO_LIMIT],
            "message": direct_result.get("message") if not direct_products else None,
            "fallback_message": None if fallback_results else "No mission-related images were found in NASA's image library.",
        },
        # A source failed, so the route tells browsers not to cache this answer (and removes the flag).
        "incomplete": bool(errors),
    }
