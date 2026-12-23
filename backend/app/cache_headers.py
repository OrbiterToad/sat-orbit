"""Cache-Control and ETag headers for the public API.

Browsers (and any CDN in front of the backend) may keep a successful GET
response for as long as its data stays useful, so repeat visits load faster and
the backend recomputes less. Every successful JSON response also gets an ETag:
once a cached copy expires the browser asks again with If-None-Match and gets an
empty 304 if nothing changed. Errors are never cached, so a cold-start 503 is
retried straight away.
"""

import hashlib
import re

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

MINUTE = 60
HOUR = 60 * MINUTE
DAY = 24 * HOUR

# (path pattern, max-age with ?at=..., max-age for "now", stale-while-revalidate)
# A request with an explicit ?at= asks about a fixed moment, so its answer only
# changes when the orbital data does; a request without it means "now".
_RULES: list[tuple[re.Pattern[str], int, int, int]] = [
    # Catalogue: elements refresh from CelesTrak about every two hours.
    (re.compile(r"^/api/satellites$"), 5 * MINUTE, 5 * MINUTE, HOUR),
    (re.compile(r"^/api/satellites/\d+$"), 10 * MINUTE, 10 * MINUTE, HOUR),
    # Bulk catalogue positions for the globe's dots: a short window of moments.
    (re.compile(r"^/api/satellites/positions$"), 5 * MINUTE, MINUTE, 0),
    # Positions, orbits and passes for a satellite.
    (re.compile(r"^/api/satellites/\d+/position$"), 5 * MINUTE, 10, 0),
    (re.compile(r"^/api/satellites/\d+/(orbit|passes)$"), 10 * MINUTE, MINUTE, 0),
    # Facts, summaries and photos change rarely.
    (re.compile(r"^/api/satellites/\d+/(metadata|mission-summary|images|spacecraft-image)$"), DAY, DAY, 7 * DAY),
    (re.compile(r"^/api/satellites/\d+/imagery$"), HOUR, HOUR, DAY),
    (re.compile(r"^/api/far/(spacecraft/-?\d+/(mission-summary|images)|sites/images)$"), DAY, DAY, 7 * DAY),
    # Precomputed shapes: halo orbits and the planets' orbit lines.
    (re.compile(r"^/api/lagrange/halo$"), DAY, DAY, 7 * DAY),
    (re.compile(r"^/api/deep-space/planets/orbits$"), DAY, DAY, 7 * DAY),
    # Far-spacecraft lists carry "now" distances.
    (re.compile(r"^/api/(lagrange|deep-space)/spacecraft$"), 2 * MINUTE, 2 * MINUTE, 10 * MINUTE),
    # Far-spacecraft details, trajectories, flybys; Lagrange points and planet positions.
    # Horizons IDs for spacecraft are negative (JWST is -170).
    (re.compile(r"^/api/(lagrange|deep-space)/spacecraft/-?\d+(/[a-z-]+)?$"), HOUR, 2 * MINUTE, HOUR),
    (re.compile(r"^/api/(lagrange/points|deep-space/planets|deep-space/dwarf-planets)$"), HOUR, 5 * MINUTE, HOUR),
    # Moon positions for a fixed 10-day block (the frontend always asks with ?at= the block's middle).
    (re.compile(r"^/api/deep-space/moons$"), DAY, 5 * MINUTE, DAY),
    # Feature usage totals for the About tab.
    (re.compile(r"^/api/usage$"), 5 * MINUTE, 5 * MINUTE, HOUR),
    # Data health for the About tab: short, so a failure shows up quickly.
    (re.compile(r"^/api/status/sources$"), MINUTE, MINUTE, 0),
]

_NO_STORE = {"/api/health", "/api/map/config"}


def cache_control_for(path: str, has_at: bool) -> str | None:
    """The Cache-Control value for a successful GET, or None to leave the response alone."""
    if path in _NO_STORE:
        return "no-store"
    for pattern, fixed_age, now_age, stale in _RULES:
        if pattern.match(path):
            age = fixed_age if has_at else now_age
            value = f"public, max-age={age}"
            if stale:
                value += f", stale-while-revalidate={stale}"
            return value
    return None


def _etag(body: bytes) -> str:
    return 'W/"' + hashlib.blake2b(body, digest_size=12).hexdigest() + '"'


def _matches(if_none_match: str, etag: str) -> bool:
    if if_none_match.strip() == "*":
        return True
    wanted = etag.removeprefix("W/")
    return any(tag.strip().removeprefix("W/") == wanted for tag in if_none_match.split(","))


class CacheHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        if request.method not in ("GET", "HEAD") or not request.url.path.startswith("/api/"):
            return response
        if not 200 <= response.status_code < 300:
            response.headers["Cache-Control"] = "no-store"
            return response
        policy = cache_control_for(request.url.path, "at" in request.query_params)
        if policy is None:
            return response
        if "cache-control" not in response.headers:
            response.headers["Cache-Control"] = policy
        if policy == "no-store" or not response.headers.get("content-type", "").startswith("application/json"):
            return response

        body = b"".join([chunk async for chunk in response.body_iterator])
        etag = _etag(body)
        not_modified = _matches(request.headers.get("if-none-match", ""), etag)
        drop = {b"content-length", b"etag"} | ({b"content-type"} if not_modified else set())
        cached = Response(content=b"" if not_modified else body, status_code=304 if not_modified else response.status_code)
        cached.raw_headers = [(key, value) for key, value in response.raw_headers if key.lower() not in drop]
        cached.headers["ETag"] = etag
        if not not_modified:
            cached.headers["Content-Length"] = str(len(body))
        return cached
