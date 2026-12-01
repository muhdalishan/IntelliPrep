"""Short videos on a topic, from YouTube (YouTube Data API v3).

Shown beside weak topics and summaries, so a student stuck on "AVL rotations" can watch a few
minutes on it. The key stays on the server. Each search costs 100 of YouTube's 10,000 free daily
units, so results are kept for a day and shared by everyone who looks up the same topic.
Without YOUTUBE_API_KEY, no videos are offered.
"""

import html
import time
from collections import OrderedDict
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.security import CurrentUser, get_current_user

router = APIRouter(prefix="/videos", tags=["videos"])

SEARCH = "https://www.googleapis.com/youtube/v3/search"
CACHE_SECONDS = 24 * 3600
CACHE_SIZE = 1000
RESULTS = 4


class Video(BaseModel):
    id: str
    title: str
    channel: str
    thumbnail: str
    url: str


_cache: OrderedDict[str, tuple[float, list[Video]]] = OrderedDict()


def _key(topic: str) -> str:
    return " ".join(topic.lower().split())


def _remember(key: str, videos: list[Video]) -> None:
    _cache[key] = (time.time(), videos)
    _cache.move_to_end(key)
    while len(_cache) > CACHE_SIZE:
        _cache.popitem(last=False)


@router.get("/status")
async def videos_status(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
) -> dict[str, bool]:
    return {"enabled": bool(get_settings().youtube_api_key)}


@router.get("")
async def find_videos(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    topic: Annotated[str, Query(min_length=2, max_length=120)],
) -> list[Video]:
    key_setting = get_settings().youtube_api_key
    if not key_setting:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Topic videos aren't set up on this server yet.",
        )
    key = _key(topic)
    cached = _cache.get(key)
    if cached and time.time() - cached[0] < CACHE_SECONDS:
        return cached[1]
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(
                SEARCH,
                params={
                    "part": "snippet",
                    "type": "video",
                    "q": f"{topic} explained",
                    "maxResults": RESULTS,
                    "safeSearch": "strict",
                    "videoEmbeddable": "true",
                    "relevanceLanguage": "en",
                    "videoDuration": "medium",
                    "key": key_setting,
                },
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail="YouTube didn't respond. Try again."
        ) from exc
    if response.status_code == 403:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Video search is used up for today. Try again tomorrow.",
        )
    if not response.is_success:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail="YouTube didn't respond. Try again."
        )
    videos = []
    for item in response.json().get("items", []):
        video_id = item.get("id", {}).get("videoId")
        snippet = item.get("snippet", {})
        if not video_id:
            continue
        thumbs = snippet.get("thumbnails", {})
        thumb = (thumbs.get("medium") or thumbs.get("high") or thumbs.get("default") or {}).get(
            "url", ""
        )
        videos.append(
            Video(
                id=video_id,
                title=html.unescape(snippet.get("title", "")),
                channel=html.unescape(snippet.get("channelTitle", "")),
                thumbnail=thumb,
                url=f"https://www.youtube.com/watch?v={video_id}",
            )
        )
    _remember(key, videos)
    return videos
