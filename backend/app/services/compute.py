"""Keep the server answering while it calculates.

The free Render plan gives the backend about a tenth of a processor. Orbit calculations run one at a time in a
worker thread, so a burst of visitors queues up instead of starving the event loop (which also answers Render's
health check: when that goes unanswered, the server is restarted). Answers that are the same for every visitor
are kept as ready-made JSON for a short while.
"""

import asyncio
import threading
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable, Hashable
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from starlette.responses import JSONResponse, Response

_worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="orbit")
MAX_ANSWERS = 24
_answers: OrderedDict[Hashable, tuple[float, bytes]] = OrderedDict()
_answers_lock = threading.Lock()


async def run(function: Callable[..., Any], *args: Any) -> Any:
    """Run a calculation in the single worker thread."""
    return await asyncio.get_running_loop().run_in_executor(_worker, function, *args)


def _kept(key: Hashable) -> bytes | None:
    with _answers_lock:
        entry = _answers.get(key)
        if entry is None or entry[0] < time.monotonic():
            return None
        _answers.move_to_end(key)
        return entry[1]


def _keep(key: Hashable, seconds: float, content: Any) -> bytes:
    body = JSONResponse(content).body
    with _answers_lock:
        _answers[key] = (time.monotonic() + seconds, body)
        _answers.move_to_end(key)
        while len(_answers) > MAX_ANSWERS:
            _answers.popitem(last=False)
    return body


def _json(body: bytes) -> Response:
    return Response(body, media_type="application/json")


async def shared_calculation(key: Hashable, seconds: float, function: Callable[..., Any], *args: Any) -> Response:
    """A calculation's result as JSON, reused for `seconds`. Requests for the same key that arrive together
    calculate once: the second one finds the first one's answer when its turn comes."""
    def work() -> bytes:
        return _kept(key) or _keep(key, seconds, function(*args))

    return _json(_kept(key) or await run(work))


async def shared_answer(key: Hashable, seconds: float, produce: Callable[[], Awaitable[Any]]) -> Response:
    """As shared_calculation, for an answer that is put together by a coroutine."""
    body = _kept(key)
    if body is None:
        content = await produce()
        body = await run(_keep, key, seconds, content)
    return _json(body)


def clear() -> None:
    with _answers_lock:
        _answers.clear()
