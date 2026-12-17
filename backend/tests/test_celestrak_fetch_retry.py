import asyncio
import unittest
from unittest.mock import patch

import httpx

from app.services import tle_service


class FlakyClient:
    calls = 0

    def __init__(self, *_args, **_kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return None

    async def get(self, url, params=None):
        FlakyClient.calls += 1
        if FlakyClient.calls == 1:
            raise httpx.ConnectTimeout("")
        return httpx.Response(200, text="OBJECT_NAME\n", request=httpx.Request("GET", url))


class CelesTrakRetryTests(unittest.TestCase):
    def test_connect_timeout_is_retried(self):
        # A single CelesTrak connect timeout used to fail the hourly refresh job outright.
        FlakyClient.calls = 0
        with patch.object(tle_service.httpx, "AsyncClient", FlakyClient), \
                patch.object(tle_service, "FETCH_RETRY_DELAYS_SECONDS", (0,)), \
                patch.object(tle_service, "MIN_REQUEST_INTERVAL_SECONDS", 0):
            body = asyncio.run(tle_service._fetch("https://example.test", {}))
        self.assertEqual(body, "OBJECT_NAME\n")
        self.assertEqual(FlakyClient.calls, 2)

    def test_gives_up_after_the_last_retry(self):
        class AlwaysDown(FlakyClient):
            async def get(self, url, params=None):
                raise httpx.ConnectTimeout("")
        with patch.object(tle_service.httpx, "AsyncClient", AlwaysDown), \
                patch.object(tle_service, "FETCH_RETRY_DELAYS_SECONDS", (0, 0)), \
                patch.object(tle_service, "MIN_REQUEST_INTERVAL_SECONDS", 0):
            with self.assertRaises(httpx.ConnectTimeout):
                asyncio.run(tle_service._fetch("https://example.test", {}))


if __name__ == "__main__":
    unittest.main()
