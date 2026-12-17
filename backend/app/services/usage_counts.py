"""Privacy-friendly feature usage counts.

The frontend reports a feature name from a fixed list, at most once per page
visit. Nothing about the visitor is kept: no cookies, IP addresses, user agents
or identifiers. The only data is a total per feature per UTC day.

Counts live in memory, are written to $DATA_DIR/usage_counts.json, and, when
USAGE_GITHUB_TOKEN is set, are saved to usage_counts.json on the repository's
`usage-data` branch so they survive Render redeploys and sleeps (the free plan
loses its disk on both).
"""

import asyncio
import base64
import json
import logging
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import httpx

from app.services import source_health

log = logging.getLogger(__name__)

# The only names the backend accepts. Keep in sync with frontend/src/usage/usageCounts.ts.
EVENTS: dict[str, str] = {
    "visit": "Visits",
    "satellite": "Opened an Earth satellite",
    "lagrange": "Opened an L1/L2 spacecraft",
    "deep_space": "Opened a deep-space spacecraft",
    "planet": "Opened a planet",
    "landing_site": "Opened a lander or rover",
    "solar_system": "Opened a solar-system view",
    "images_tab": "Images tab",
    "planets_tab": "Planets tab",
    "observation_tab": "Observation point tab",
    "about_tab": "About tab",
    "ground_station": "Added a ground station",
    "use_my_location": "Used my location",
    "pass_alert": "Set a pass alert",
    "share_link": "Shared a link",
    "time_travel": "Moved the time",
    "speed": "Changed the speed",
    "map_2d": "Switched to the 2D map",
    "star_names": "Turned on star names",
    "catalogue_dots": "Turned on catalogue dots",
    "walkthrough": "Replayed the walkthrough",
}

KEEP_DAYS = 400
# A ceiling per feature per day, so a script can't grow the file without bound.
DAILY_CAP = 100_000
SAVE_TO_DISK_EVERY = 60  # seconds
SAVE_TO_GITHUB_EVERY = 30 * 60  # seconds

LOCAL_PATH = Path(os.getenv("USAGE_COUNTS_PATH", str(Path(os.getenv("DATA_DIR", "/data")) / "usage_counts.json")))
GITHUB_REPO = os.getenv("USAGE_GITHUB_REPO", "OrbiterToad/sat-orbit")
GITHUB_BRANCH = os.getenv("USAGE_GITHUB_BRANCH", "usage-data")
GITHUB_FILE = "usage_counts.json"
BRANCH_README = (
    "# Usage counts\n\nData-only branch. The sat-orbit backend saves its anonymous feature counts here as "
    f"`{GITHUB_FILE}`. It shares no history with the code.\n"
)
GITHUB_API = "https://api.github.com"


def _today() -> date:
    return datetime.now(timezone.utc).date()


class UsageCounts:
    def __init__(self) -> None:
        self.days: dict[str, dict[str, int]] = {}
        self.since: str | None = None
        self.saved_at: str | None = None  # when the counts last reached the GitHub data branch
        self.dirty_disk = False
        self.dirty_remote = False
        self.last_disk_save = 0.0
        self.remote_sha: str | None = None
        self.loaded = False

    # --- counting -----------------------------------------------------------
    def record(self, event: str, today: date | None = None) -> bool:
        if event not in EVENTS:
            return False
        day = (today or _today()).isoformat()
        if self.since is None or day < self.since:
            self.since = day
        bucket = self.days.setdefault(day, {})
        if bucket.get(event, 0) >= DAILY_CAP:
            return True
        bucket[event] = bucket.get(event, 0) + 1
        self.dirty_disk = self.dirty_remote = True
        self._prune(today or _today())
        return True

    def _prune(self, today: date) -> None:
        oldest = (today - timedelta(days=KEEP_DAYS)).isoformat()
        for day in [day for day in self.days if day < oldest]:
            del self.days[day]

    def summary(self, days: int = 30, today: date | None = None) -> dict:
        today = today or _today()
        first = (today - timedelta(days=days - 1)).isoformat()
        totals = {event: 0 for event in EVENTS}
        for day, counts in self.days.items():
            if day >= first:
                for event, count in counts.items():
                    if event in totals:
                        totals[event] += count
        features = sorted(
            ({"id": event, "label": EVENTS[event], "count": count} for event, count in totals.items() if event != "visit" and count > 0),
            key=lambda item: (-item["count"], item["label"]),
        )
        return {
            "days": days,
            "since": max(self.since, first) if self.since else None,
            "visits": totals["visit"],
            "features": features,
        }

    # --- storage ------------------------------------------------------------
    def to_json(self) -> dict:
        return {"since": self.since, "saved_at": self.saved_at, "days": dict(sorted(self.days.items()))}

    def merge(self, saved: dict) -> None:
        """Fold saved counts in, keeping the larger total for each day and feature."""
        days = saved.get("days") if isinstance(saved, dict) else None
        if not isinstance(days, dict):
            return
        for day, counts in days.items():
            if not isinstance(counts, dict):
                continue
            bucket = self.days.setdefault(str(day), {})
            for event, count in counts.items():
                if event in EVENTS and isinstance(count, int) and count > bucket.get(event, 0):
                    bucket[event] = count
        saved_at = saved.get("saved_at")
        if isinstance(saved_at, str) and (self.saved_at is None or saved_at > self.saved_at):
            self.saved_at = saved_at
        since = saved.get("since")
        if isinstance(since, str) and (self.since is None or since < self.since):
            self.since = since

    def load_local(self) -> None:
        try:
            self.merge(json.loads(LOCAL_PATH.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            pass

    def save_local(self, now: float) -> None:
        self.last_disk_save = now
        self.dirty_disk = False
        try:
            LOCAL_PATH.parent.mkdir(parents=True, exist_ok=True)
            temporary = LOCAL_PATH.with_suffix(".json.tmp")
            temporary.write_text(json.dumps(self.to_json(), separators=(",", ":")), encoding="utf-8")
            os.replace(temporary, LOCAL_PATH)
        except OSError:
            pass


counts = UsageCounts()
_lock = asyncio.Lock()


def token_configured() -> bool:
    return bool(_token())


def _token() -> str:
    return os.getenv("USAGE_GITHUB_TOKEN", "").strip()


def _headers() -> dict[str, str]:
    return {
        "Authorization": f"Bearer {_token()}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "sat-orbit-usage-counts",
    }


async def _fetch_remote(client: httpx.AsyncClient) -> dict | None:
    """Read the saved counts from the data branch, remembering the file's sha. None if absent."""
    response = await client.get(f"{GITHUB_API}/repos/{GITHUB_REPO}/contents/{GITHUB_FILE}", params={"ref": GITHUB_BRANCH}, headers=_headers())
    if response.status_code == 404:
        counts.remote_sha = None
        return None
    response.raise_for_status()
    body = response.json()
    counts.remote_sha = body.get("sha")
    return json.loads(base64.b64decode(body.get("content", "")).decode("utf-8"))


DATA_FILES = {"README.md", GITHUB_FILE}
_branch_checked = False  # the branch was confirmed data-only during this run


async def _orphan_commit(client: httpx.AsyncClient, counts_blob_sha: str | None) -> str:
    """A commit with no parents holding the README (and the saved counts file, when there is one)."""
    entries = [{"path": "README.md", "mode": "100644", "type": "blob", "content": BRANCH_README}]
    if counts_blob_sha:
        entries.append({"path": GITHUB_FILE, "mode": "100644", "type": "blob", "sha": counts_blob_sha})
    tree = await client.post(f"{GITHUB_API}/repos/{GITHUB_REPO}/git/trees", headers=_headers(), json={"tree": entries})
    tree.raise_for_status()
    commit = await client.post(f"{GITHUB_API}/repos/{GITHUB_REPO}/git/commits", headers=_headers(),
                               json={"message": "Usage counts (data only)", "tree": tree.json()["sha"], "parents": []})
    commit.raise_for_status()
    return commit.json()["sha"]


async def _make_data_only(client: httpx.AsyncClient, head_sha: str) -> None:
    """Older versions started the branch from master, so it carried a full copy of the code and its history.
    If the branch holds anything besides the counts and README, replace it with one parentless commit that
    keeps the current counts file exactly as saved."""
    head = await client.get(f"{GITHUB_API}/repos/{GITHUB_REPO}/git/commits/{head_sha}", headers=_headers())
    head.raise_for_status()
    tree = await client.get(f"{GITHUB_API}/repos/{GITHUB_REPO}/git/trees/{head.json()['tree']['sha']}", headers=_headers())
    tree.raise_for_status()
    entries = {entry["path"]: entry for entry in tree.json()["tree"]}
    if set(entries) <= DATA_FILES:
        return
    counts_entry = entries.get(GITHUB_FILE)
    commit_sha = await _orphan_commit(client, counts_entry["sha"] if counts_entry else None)
    # force=False would refuse (the new commit doesn't descend from the old head); the old head was read just above.
    moved = await client.patch(f"{GITHUB_API}/repos/{GITHUB_REPO}/git/refs/heads/{GITHUB_BRANCH}", headers=_headers(),
                               json={"sha": commit_sha, "force": True})
    moved.raise_for_status()
    log.info("Usage counts branch %s reset to a data-only commit", GITHUB_BRANCH)


async def _ensure_branch(client: httpx.AsyncClient) -> None:
    """Make sure the data branch exists and holds only data, with no history shared with the code."""
    global _branch_checked
    if _branch_checked:
        return
    branch = await client.get(f"{GITHUB_API}/repos/{GITHUB_REPO}/git/ref/heads/{GITHUB_BRANCH}", headers=_headers())
    if branch.status_code != 404:
        branch.raise_for_status()
        await _make_data_only(client, branch.json()["object"]["sha"])
        _branch_checked = True
        return
    commit_sha = await _orphan_commit(client, None)  # the first save adds the counts file
    created = await client.post(f"{GITHUB_API}/repos/{GITHUB_REPO}/git/refs", headers=_headers(),
                                json={"ref": f"refs/heads/{GITHUB_BRANCH}", "sha": commit_sha})
    if created.status_code != 422:  # 422: someone else created it first
        created.raise_for_status()
    _branch_checked = True


async def _push_remote(client: httpx.AsyncClient) -> None:
    counts.saved_at = datetime.now(timezone.utc).isoformat()
    payload = {
        "message": "Update usage counts",
        "content": base64.b64encode((json.dumps(counts.to_json(), indent=1) + "\n").encode("utf-8")).decode("ascii"),
        "branch": GITHUB_BRANCH,
    }
    if counts.remote_sha:
        payload["sha"] = counts.remote_sha
    response = await client.put(f"{GITHUB_API}/repos/{GITHUB_REPO}/contents/{GITHUB_FILE}", headers=_headers(), json=payload)
    if response.status_code in (409, 422):
        # The file changed underneath us (another instance): merge theirs and retry once.
        saved = await _fetch_remote(client)
        if saved:
            counts.merge(saved)
        payload["content"] = base64.b64encode((json.dumps(counts.to_json(), indent=1) + "\n").encode("utf-8")).decode("ascii")
        payload.pop("sha", None)
        if counts.remote_sha:
            payload["sha"] = counts.remote_sha
        response = await client.put(f"{GITHUB_API}/repos/{GITHUB_REPO}/contents/{GITHUB_FILE}", headers=_headers(), json=payload)
    response.raise_for_status()
    counts.remote_sha = response.json()["content"]["sha"]
    counts.dirty_remote = False


async def load() -> None:
    """Load saved counts at startup: the local file and the data branch.

    Both hold the same history, so they combine by the larger value; anything
    counted while they were loading is then added on top.
    """
    base = UsageCounts()
    base.load_local()
    if _token():
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                saved = await _fetch_remote(client)
                if saved:
                    base.merge(saved)
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            log.warning("Could not load usage counts from GitHub: %s", exc)
    pending = counts.days
    counts.days, counts.since, counts.saved_at = base.days, base.since, base.saved_at
    for day, bucket in pending.items():
        target = counts.days.setdefault(day, {})
        for event, count in bucket.items():
            target[event] = target.get(event, 0) + count
        if counts.since is None or day < counts.since:
            counts.since = day
    counts.loaded = True


async def save_to_github() -> None:
    if not _token() or not counts.dirty_remote:
        return
    async with _lock:
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                await _ensure_branch(client)
                if counts.remote_sha is None:
                    saved = await _fetch_remote(client)
                    if saved:
                        counts.merge(saved)
                await _push_remote(client)
            source_health.ok("usage_save")
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            log.warning("Could not save usage counts to GitHub: %s", exc)
            source_health.failed("usage_save", source_health.describe(exc))


async def run_periodic_saves() -> None:
    while True:
        await asyncio.sleep(SAVE_TO_GITHUB_EVERY)
        await save_to_github()


# A ceiling per feature per minute across all visitors, so a script can't inflate the totals in bulk.
# Nothing about the sender is looked at; real use is a few counts a minute at most.
MINUTE_CAP = int(os.getenv("USAGE_MINUTE_CAP", "120"))
_minute: list = [None, {}]  # [minute number, {event: count this minute}]


def _over_minute_cap(event: str, now: float) -> bool:
    minute = int(now // 60)
    if _minute[0] != minute:
        _minute[0], _minute[1] = minute, {}
    seen = _minute[1].get(event, 0)
    _minute[1][event] = seen + 1
    return seen >= MINUTE_CAP


def record(event: str, now: float) -> bool:
    if event in EVENTS and _over_minute_cap(event, now):
        return True
    accepted = counts.record(event)
    if accepted and counts.dirty_disk and now - counts.last_disk_save >= SAVE_TO_DISK_EVERY:
        counts.save_local(now)
    return accepted


async def shutdown() -> None:
    if counts.dirty_disk:
        counts.save_local(0)
    await save_to_github()
