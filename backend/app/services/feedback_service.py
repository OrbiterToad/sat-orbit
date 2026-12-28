"""Visitor feedback: turns a message from the site's Feedback window into a GitHub issue.

Visitors need no account, and nothing that identifies them is added. The issue is public, which the window says.
It needs a token that may create issues: FEEDBACK_GITHUB_TOKEN, else USAGE_GITHUB_TOKEN.
"""

import logging
import os
import re
import textwrap
import time
from typing import Literal
from urllib.parse import parse_qsl, urlencode

import httpx
from pydantic import BaseModel, Field, field_validator

log = logging.getLogger(__name__)

REPO = os.getenv("FEEDBACK_GITHUB_REPO", "OrbiterToad/sat-orbit")
SITE = os.getenv("FEEDBACK_SITE_URL", "https://orbitertoad.github.io/sat-orbit/")
# Across all visitors, because nothing about the sender is looked at. A script can't fill the repository with issues.
MINUTE_CAP = 5
DAY_CAP = 50

KINDS = {"bug": ("Bug", ["feedback", "bug"]), "feature": ("Feature request", ["feedback", "enhancement"]), "other": ("Feedback", ["feedback"])}
# The only parts of the site's address that are passed on.
_VIEW_PARAMS = {"sat": r"\d{1,9}", "far": r"[a-z]{4,10}:[A-Za-z0-9-]{1,60}", "source": r"[a-z]{1,12}"}

_sent: list[float] = []


class Feedback(BaseModel):
    kind: Literal["bug", "feature", "other"]
    message: str = Field(max_length=4000)
    view: str = Field("", max_length=500)
    screen: str = Field("", max_length=20)

    @field_validator("message")
    @classmethod
    def _not_empty(cls, value: str) -> str:
        value = "".join(char for char in value.replace("\r\n", "\n") if char == "\n" or char.isprintable()).strip()
        if len(value) < 3:
            raise ValueError("The message is empty.")
        return value


class TooMany(Exception):
    pass


class Unavailable(Exception):
    pass


def _token() -> str:
    return (os.getenv("FEEDBACK_GITHUB_TOKEN") or os.getenv("USAGE_GITHUB_TOKEN") or "").strip()


def _view_link(view: str) -> str:
    params = [(key, value) for key, value in parse_qsl(view.lstrip("?")) if key in _VIEW_PARAMS and re.fullmatch(_VIEW_PARAMS[key], value)]
    return SITE + (f"?{urlencode(params, safe=':')}" if params else "")


def issue(feedback: Feedback, browser: str) -> dict:
    """The issue to create. The message sits in a code block, so it can't mention people, link or embed anything."""
    name, labels = KINDS[feedback.kind]
    lines = [part for line in feedback.message.split("\n") for part in (textwrap.wrap(line, 100, break_on_hyphens=False) or [""])]
    fence = "`" * (max((len(run) for run in re.findall(r"`+", feedback.message)), default=0) + 3)
    details = [f"- View: {_view_link(feedback.view)}"]
    if re.fullmatch(r"\d{1,5}x\d{1,5}", feedback.screen):
        details.append(f"- Window: {feedback.screen}")
    browser = re.sub(r"[^\w .,;:/()+-]", "", browser, flags=re.ASCII)[:250].strip()
    if browser:
        details.append(f"- Browser: `{browser}`")
    first_line = feedback.message.split("\n", 1)[0]
    # A mention in a title notifies nobody, but reads like one.
    title = textwrap.shorten(first_line.replace("@", ""), 80, placeholder="…") or "Message from a visitor"
    return {
        "title": f"{name}: {title}",
        "body": "\n".join([f"{fence}text", *lines, fence, "", *details, "", "_Sent by a visitor with the Feedback button on the site._"]),
        "labels": labels,
    }


def _claim_slot(now: float) -> None:
    _sent[:] = [moment for moment in _sent if now - moment < 86_400]
    if len(_sent) >= DAY_CAP or sum(now - moment < 60 for moment in _sent) >= MINUTE_CAP:
        raise TooMany
    _sent.append(now)


async def send(feedback: Feedback, browser: str) -> str:
    """Create the issue and return its address."""
    token = _token()
    if not token:
        raise Unavailable
    _claim_slot(time.monotonic())
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(
                f"https://api.github.com/repos/{REPO}/issues",
                headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
                         "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "sat-orbit-feedback"},
                json=issue(feedback, browser),
            )
            response.raise_for_status()
            return response.json()["html_url"]
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        log.warning("Could not save feedback to GitHub: %s", exc)
        raise Unavailable from exc
