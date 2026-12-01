"""Topic videos from YouTube: safe search, one search per topic per day, honest when unavailable."""

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.modules.videos import router as videos

client = TestClient(app)


@pytest.fixture
def headers(make_token):
    return {"Authorization": f"Bearer {make_token()}"}


@pytest.fixture
def youtube(monkeypatch):
    monkeypatch.setattr(get_settings(), "youtube_api_key", "yt-key")
    videos._cache.clear()
    searches: list[dict] = []
    reply = {"status": 200}

    def handle(request: httpx.Request) -> httpx.Response:
        searches.append(dict(request.url.params))
        if reply["status"] != 200:
            return httpx.Response(reply["status"], json={"error": {}})
        return httpx.Response(
            200,
            json={
                "items": [
                    {
                        "id": {"videoId": "abc123"},
                        "snippet": {
                            "title": "AVL Trees &amp; Rotations",
                            "channelTitle": "CS Dojo",
                            "thumbnails": {
                                "medium": {"url": "https://i.ytimg.com/vi/abc123/mq.jpg"}
                            },
                        },
                    },
                    {"id": {"channelId": "not-a-video"}, "snippet": {}},
                ]
            },
        )

    real = httpx.AsyncClient
    monkeypatch.setattr(
        videos.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handle), **kw)
    )
    return searches, reply


def test_videos_for_a_topic_are_safe_and_cached(youtube, headers) -> None:
    searches, _ = youtube
    first = client.get("/api/videos", params={"topic": "AVL rotations"}, headers=headers)
    assert first.json() == [
        {
            "id": "abc123",
            "title": "AVL Trees & Rotations",
            "channel": "CS Dojo",
            "thumbnail": "https://i.ytimg.com/vi/abc123/mq.jpg",
            "url": "https://www.youtube.com/watch?v=abc123",
        }
    ]
    [search] = searches
    assert search["safeSearch"] == "strict" and search["q"] == "AVL rotations explained"
    assert search["key"] == "yt-key"
    # The same topic again (any spacing or case) is served from the day's cache.
    client.get("/api/videos", params={"topic": "  avl   ROTATIONS "}, headers=headers)
    assert len(searches) == 1


def test_used_up_quota_is_explained(youtube, headers) -> None:
    _, reply = youtube
    reply["status"] = 403
    response = client.get("/api/videos", params={"topic": "heaps"}, headers=headers)
    assert response.status_code == 503 and "tomorrow" in response.json()["detail"]


def test_without_a_key_there_are_no_videos(monkeypatch, headers) -> None:
    monkeypatch.setattr(get_settings(), "youtube_api_key", "")
    assert client.get("/api/videos/status", headers=headers).json() == {"enabled": False}
    assert client.get("/api/videos", params={"topic": "heaps"}, headers=headers).status_code == 503
    assert client.get("/api/videos", params={"topic": "heaps"}).status_code == 401
