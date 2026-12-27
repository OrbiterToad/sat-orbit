"""Start the repository's data jobs on GitHub when a scheduled run was skipped.

GitHub often drops scheduled runs, but runs started on demand do begin. This needs a token with Actions write
access (TLE_GITHUB_TOKEN, else USAGE_GITHUB_TOKEN); without one nothing happens.
"""

import logging
import os
from datetime import datetime, timedelta, timezone

import httpx

logger = logging.getLogger(__name__)

REPO = os.getenv("TLE_SNAPSHOT_GITHUB_REPO", "OrbiterToad/sat-orbit")
REF = os.getenv("TLE_SNAPSHOT_WORKFLOW_REF", "master")


def token() -> str:
    return (os.getenv("TLE_GITHUB_TOKEN") or os.getenv("USAGE_GITHUB_TOKEN") or "").strip()


def headers(value: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {value}", "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "sat-orbit-data-jobs"}


async def start(workflow: str, unless_run_within: timedelta | None = None) -> bool:
    """Start `workflow`; True when GitHub accepted it. With `unless_run_within`, a run that began that recently
    (still going, or failed) is left alone, so a server that restarts often doesn't start one job after another."""
    value = token()
    if not value:
        return False
    url = f"https://api.github.com/repos/{REPO}/actions/workflows/{workflow}"
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            if unless_run_within is not None:
                latest = await client.get(f"{url}/runs", params={"per_page": 1}, headers=headers(value))
                latest.raise_for_status()
                runs = latest.json().get("workflow_runs") or []
                if runs and datetime.now(timezone.utc) - datetime.fromisoformat(runs[0]["created_at"].replace("Z", "+00:00")) < unless_run_within:
                    return False
            response = await client.post(f"{url}/dispatches", headers=headers(value), json={"ref": REF})
            response.raise_for_status()
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        logger.warning("Could not start the %s job on GitHub: %r", workflow, exc)
        return False
    logger.info("Started the %s job on GitHub.", workflow)
    return True
