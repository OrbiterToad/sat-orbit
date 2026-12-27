import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx

from app.services import satellite_images_service as images
from app.services.cache_store import write_cache


class SatelliteImagesServiceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        images._cache.clear()

    def test_iss_shuttle_photo_is_rejected_but_station_photo_is_kept(self):
        shuttle = {
            "data": [{"title": "Space Shuttle docked to the International Space Station"}],
            "links": [{"rel": "preview", "href": "https://images-assets.nasa.gov/image/shuttle.jpg"}],
        }
        station = {
            "data": [{"title": "International Space Station photographed in orbit"}],
            "links": [{"rel": "preview", "href": "https://images-assets.nasa.gov/image/iss.jpg"}],
        }
        aliases = images._aliases(25544, "ISS")
        self.assertIsNone(images._photo_candidate(shuttle, aliases, "NASA"))
        self.assertTrue(images._photo_candidate(station, aliases, "NASA")["title"].startswith("International Space Station"))

    async def test_image_cache_persists_and_expired_cache_survives_provider_failure(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(images, "CACHE_DIR", Path(directory)):
            key = (25544, "auto", "nasa-photos", "iss")
            value = {"results": [{"title": "ISS"}], "message": None}
            fetch = AsyncMock(return_value=value)
            self.assertEqual(value, await images._load_cached(key, fetch))
            images._cache.clear()
            refresh = AsyncMock(side_effect=httpx.ConnectError("offline"))
            self.assertEqual(value, await images._load_cached(key, refresh))
            refresh.assert_not_awaited()

            expired_at = datetime.now(timezone.utc) - timedelta(hours=25)
            path = Path(directory) / "25544" / "auto-nasa-photos-iss.json"
            write_cache(path, expired_at, value)
            images._cache.clear()
            self.assertEqual(value, await images._load_cached(key, refresh))
            refresh.assert_awaited_once()

    async def test_mission_images_are_clearly_fallback_when_direct_product_is_missing(self):
        mission_photo = {
            "title": "Earth photographed from ISS",
            "image_url": "https://images-assets.nasa.gov/image/earth.jpg",
            "source": "NASA Image and Video Library",
            "source_url": "https://images.nasa.gov/details/earth",
            "date_created": "2020-01-01T00:00:00Z",
            "credit": "NASA",
            "category": "mission_related",
            "note": "Mission-related imagery. Available metadata does not confirm that this image was captured by the satellite itself.",
        }

        async def cached_response(key, fetch):
            if key[2] == "nasa-photos":
                return {"results": [], "mission_fallback": [mission_photo], "message": None}
            return {"results": [], "message": "No verified spacecraft photos."}

        with patch.object(images, "_load_cached", side_effect=cached_response), patch.object(
            images, "get_gibs_imagery", new=AsyncMock(return_value={"available": False, "message": "No direct product."})
        ):
            result = await images.get_satellite_images(25544, "ISS")

        self.assertEqual([], result["satellite_imagery"]["direct_products"])
        self.assertEqual("mission_related", result["satellite_imagery"]["mission_fallback"][0]["category"])
        self.assertIn("does not confirm", result["satellite_imagery"]["mission_fallback"][0]["note"])

    async def test_direct_product_suppresses_mission_fallback_lookup(self):
        async def cached_response(key, fetch):
            return {"results": [], "message": "No spacecraft photos."}

        direct = {"available": True, "image_url": "https://gibs.earthdata.nasa.gov/product.png", "title": "True Color"}
        with patch.object(images, "_load_cached", side_effect=cached_response), patch.object(
            images, "get_gibs_imagery", new=AsyncMock(return_value=direct)
        ):
            result = await images.get_satellite_images(25994, "Terra")

        self.assertEqual("direct_platform", result["satellite_imagery"]["direct_products"][0]["category"])
        self.assertEqual([], result["satellite_imagery"]["mission_fallback"])

    def test_commons_previews_on_the_new_thumbnail_host_are_kept(self):
        """Regression: Wikimedia moved previews to thumb.wikimedia.org and every Commons photo was dropped."""
        page = {"title": "File:SAOCOM 1A satellite.jpg", "imageinfo": [{
            "thumburl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/SAOCOM_1A_satellite.jpg/960px-SAOCOM_1A_satellite.jpg?utm_source=commons",
            "extmetadata": {"ImageDescription": {"value": "The SAOCOM 1A satellite during integration"}}}]}
        photo = images._commons_candidate(page, ("SAOCOM 1A",))
        self.assertTrue(photo["image_url"].endswith("/960px-SAOCOM_1A_satellite.jpg"))

    def test_commons_captions_leave_out_hidden_markup(self):
        """Regression: captions showed raw HTML in the date and the author twice, from Wikimedia's hidden copies."""
        page = {"title": "File:SAOCOM 1A satellite.jpg", "imageinfo": [{
            "thumburl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/SAOCOM_1A_satellite.jpg/960px-SAOCOM_1A_satellite.jpg",
            "extmetadata": {
                "ImageDescription": {"value": "The SAOCOM 1A satellite during integration"},
                "Artist": {"value": 'Unknown author<span style="display: none;">Unknown author</span>'},
                "DateTimeOriginal": {"value": 'circa 1997<div style="display: none;">date QS:P,+1997-00-00T00:00:00Z/9</div>'}}}]}
        photo = images._commons_candidate(page, ("SAOCOM 1A",))
        self.assertEqual("circa 1997", photo["date_created"])
        self.assertEqual("Unknown author", photo["credit"])

    def test_style_sheets_are_not_photos_of_the_chinese_space_station(self):
        page = {"title": "File:CSS logo and example.png", "imageinfo": [{
            "thumburl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/CSS.png/960px-CSS.png",
            "extmetadata": {"ImageDescription": {"value": "A CSS style sheet"}}}]}
        self.assertIsNone(images._commons_candidate(page, ("CSS",)))


if __name__ == "__main__":
    unittest.main()


class LandingSiteImageTests(unittest.IsolatedAsyncioTestCase):
    """Regression: landing sites used to show the ISS's photos because they had no image lookup of their own."""

    def setUp(self):
        images._cache.clear()

    def test_site_aliases_split_craft_and_bracketed_names(self):
        self.assertEqual(images.site_aliases("Perseverance and Ingenuity"), ("Perseverance", "Ingenuity"))
        self.assertEqual(images.site_aliases("Odysseus (IM-1)"), ("IM-1", "Odysseus"))
        self.assertEqual(images.site_aliases("Chang’e 4 and Yutu-2"), ("Chang'e 4", "Yutu-2"))
        self.assertEqual(images.site_aliases("Apollo 11"), ("Apollo 11",))

    async def test_site_images_search_the_lander_not_the_iss(self):
        empty = {"results": [], "mission_fallback": [], "message": None}
        with tempfile.TemporaryDirectory() as directory, patch.object(images, "CACHE_DIR", Path(directory)), \
                patch.object(images, "_fetch_nasa_photos", AsyncMock(return_value=empty)) as nasa, \
                patch.object(images, "_fetch_commons_photos", AsyncMock(return_value=empty)):
            result = await images.get_satellite_images(0, "Viking 1", "site", None, direct_imagery=False,
                                                       aliases=images.site_aliases("Viking 1"))
        nasa.assert_awaited_once_with(("Viking 1",))
        self.assertFalse(result["satellite_imagery"]["direct_products"])
