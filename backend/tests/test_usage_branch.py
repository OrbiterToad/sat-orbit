"""The usage-data branch holds only data and shares no history with the code."""

import asyncio
import json

import httpx
import pytest

from app.services import usage_counts


def _run(handler):
    calls = []

    def recording(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content) if request.content else None
        calls.append((request.method, request.url.path, body))
        return handler(request)

    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(recording)) as client:
            await usage_counts._ensure_branch(client)

    asyncio.run(go())
    return calls


def _body(calls, method, suffix):
    return next(body for m, path, body in calls if m == method and path.endswith(suffix))


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    monkeypatch.setenv("USAGE_GITHUB_TOKEN", "test")
    monkeypatch.setattr(usage_counts, "_branch_checked", False)


def test_a_new_branch_is_an_orphan_with_only_a_readme():
    def handler(request):
        if request.method == "GET":
            return httpx.Response(404, json={})
        if request.url.path.endswith("/git/trees"):
            return httpx.Response(201, json={"sha": "tree1"})
        if request.url.path.endswith("/git/commits"):
            return httpx.Response(201, json={"sha": "commit1"})
        return httpx.Response(201, json={})

    calls = _run(handler)
    assert [entry["path"] for entry in _body(calls, "POST", "/git/trees")["tree"]] == ["README.md"]
    assert _body(calls, "POST", "/git/commits")["parents"] == []
    assert _body(calls, "POST", "/git/refs") == {"ref": "refs/heads/usage-data", "sha": "commit1"}


def test_a_branch_copied_from_master_is_replaced_keeping_the_counts():
    def handler(request):
        path = request.url.path
        if request.method == "GET" and path.endswith("/git/ref/heads/usage-data"):
            return httpx.Response(200, json={"object": {"sha": "oldhead"}})
        if request.method == "GET" and path.endswith("/git/commits/oldhead"):
            return httpx.Response(200, json={"tree": {"sha": "oldtree"}})
        if request.method == "GET" and path.endswith("/git/trees/oldtree"):
            return httpx.Response(200, json={"tree": [
                {"path": "backend", "type": "tree", "sha": "b"}, {"path": "README.md", "type": "blob", "sha": "r"},
                {"path": "usage_counts.json", "type": "blob", "sha": "countsblob"}]})
        if path.endswith("/git/trees"):
            return httpx.Response(201, json={"sha": "newtree"})
        if path.endswith("/git/commits"):
            return httpx.Response(201, json={"sha": "newcommit"})
        return httpx.Response(200, json={})

    calls = _run(handler)
    tree = _body(calls, "POST", "/git/trees")["tree"]
    assert {entry["path"] for entry in tree} == {"README.md", "usage_counts.json"}
    assert next(e for e in tree if e["path"] == "usage_counts.json")["sha"] == "countsblob"
    assert _body(calls, "POST", "/git/commits")["parents"] == []
    assert _body(calls, "PATCH", "/git/refs/heads/usage-data") == {"sha": "newcommit", "force": True}
    # Checked once per run: the next save doesn't look again.
    assert _run(handler) == []


def test_a_clean_branch_is_left_alone():
    def handler(request):
        path = request.url.path
        if path.endswith("/git/ref/heads/usage-data"):
            return httpx.Response(200, json={"object": {"sha": "head"}})
        if path.endswith("/git/commits/head"):
            return httpx.Response(200, json={"tree": {"sha": "t"}})
        if path.endswith("/git/trees/t"):
            return httpx.Response(200, json={"tree": [{"path": "README.md"}, {"path": "usage_counts.json"}]})
        raise AssertionError(f"unexpected {request.method} {path}")

    calls = _run(handler)
    assert all(method == "GET" for method, _, _ in calls)
