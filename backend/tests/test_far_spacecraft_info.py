import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

from app.services import mission_summary_service as summaries
from app.services import satellite_images_service as images


class FarSpacecraftInfoTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        images._cache.clear()
        summaries._cache.clear()

    async def test_far_spacecraft_images_skip_earth_imagery(self):
        photos = AsyncMock(return_value={"results": [], "mission_fallback": []})
        gibs = AsyncMock()
        with tempfile.TemporaryDirectory() as directory, patch.object(images, "CACHE_DIR", Path(directory)), \
                patch.object(images, "_fetch_nasa_photos", photos), patch.object(images, "_fetch_commons_photos", photos), \
                patch.object(images, "get_gibs_imagery", gibs):
            result = await images.get_satellite_images(-31, "Voyager 1", "horizons", None, direct_imagery=False)
        gibs.assert_not_awaited()
        self.assertEqual([], result["satellite_imagery"]["direct_products"])
        self.assertIn("Earth imagery", result["satellite_imagery"]["message"])

    async def test_mission_summary_by_cospar_only_skips_norad_lookup(self):
        fetch = AsyncMock(return_value={"summary": "Voyager 1 is a space probe.", "source_url": "https://en.wikipedia.org/?curid=1"})
        with tempfile.TemporaryDirectory() as directory, patch.object(summaries, "CACHE_DIR", Path(directory)), \
                patch.object(summaries, "_fetch_summary", fetch):
            result = await summaries.get_mission_summary(None, "1977-084A")
        fetch.assert_awaited_once_with(None, "1977-084A", None)
        self.assertEqual("Voyager 1 is a space probe.", result["summary"])

    async def test_mission_summary_without_ids_is_empty(self):
        self.assertEqual({"summary": None, "source_url": None}, await summaries.get_mission_summary(None, None))
