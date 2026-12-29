from __future__ import annotations

import threading
import time
from collections import OrderedDict, deque
from typing import Deque

from fastapi import HTTPException, Request, status

from app.core.config import settings


class InMemoryRateLimiter:
    """Thread-safe bounded sliding-window rate limiter with optional Redis backing."""

    def __init__(self, max_requests_per_minute: int, max_clients: int = 4096, namespace: str = "api") -> None:
        self.max_requests = max_requests_per_minute
        self.max_clients = max_clients
        self.namespace = namespace
        self._hits: OrderedDict[str, Deque[float]] = OrderedDict()
        self._lock = threading.Lock()
        self._redis_client = None
        self._redis_checked = False

    def _get_redis(self):
        if self._redis_checked:
            return self._redis_client
        with self._lock:
            if self._redis_checked:
                return self._redis_client
            self._redis_checked = True
            if not settings.USE_CELERY and not settings.is_production:
                return None
            try:
                import redis

                client = redis.Redis.from_url(settings.REDIS_URL, socket_connect_timeout=0.5, socket_timeout=0.5)
                client.ping()
                self._redis_client = client
            except Exception:
                self._redis_client = None
            return self._redis_client

    def check(self, key: str) -> None:
        r_client = self._get_redis()
        if r_client is not None:
            try:
                bucket = f"knowvia:rl:{self.namespace}:{key}:{int(time.time() // 60)}"
                count = r_client.incr(bucket)
                if count == 1:
                    r_client.expire(bucket, 65)
                if int(count) > self.max_requests:
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail="Rate limit exceeded. Please wait briefly before retrying.",
                    )
                return
            except HTTPException:
                raise
            except Exception:
                pass

        now = time.monotonic()
        cutoff = now - 60.0
        with self._lock:
            window = self._hits.get(key)
            if window is None:
                window = deque()
                self._hits[key] = window
            else:
                self._hits.move_to_end(key)

            while window and window[0] < cutoff:
                window.popleft()

            if len(self._hits) > self.max_clients:
                stale = [k for k, dq in self._hits.items() if k != key and (not dq or dq[-1] < cutoff)]
                for k in stale:
                    del self._hits[k]
                while len(self._hits) > self.max_clients:
                    oldest_k, _ = self._hits.popitem(last=False)
                    if oldest_k == key:
                        self._hits[oldest_k] = window
                        break

            if len(window) >= self.max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please wait briefly before retrying.",
                )
            window.append(now)


def _client_key(request: Request) -> str:
    if settings.TRUST_PROXY_HEADERS:
        fwd = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
        if fwd:
            return fwd
    return request.client.host if request.client else "local"


rate_limiter = InMemoryRateLimiter(settings.RATE_LIMIT_PER_MINUTE, namespace="api")
auth_rate_limiter = InMemoryRateLimiter(max(30, min(settings.RATE_LIMIT_PER_MINUTE, 60)), namespace="auth")


async def enforce_rate_limit(request: Request) -> None:
    rate_limiter.check(_client_key(request))


async def enforce_auth_rate_limit(request: Request) -> None:
    auth_rate_limiter.check(_client_key(request))
