"""Build the Lagrange spacecraft registry from JPL Horizons (weekly job and manual trigger).

Usage: python -m app.services.lagrange_discovery
Writes LAGRANGE_REGISTRY_PATH (default $DATA_DIR/lagrange_registry.json).
"""

import asyncio
from collections import Counter

from app.services import lagrange_service


async def main() -> None:
    progress: dict = {}
    registry = await lagrange_service.discover(progress)
    lagrange_service.save_registry(registry)
    counts = Counter(entry.get("classification") for entry in registry["spacecraft"])
    print(f"Classified {progress.get('checked', 0)} Horizons spacecraft at {registry['discovered_at']}: {dict(counts)}")
    for entry in lagrange_service.lagrange_entries(registry):
        print(f"  {entry['classification']}: {entry['name']} ({entry['id']})")


if __name__ == "__main__":
    asyncio.run(main())
