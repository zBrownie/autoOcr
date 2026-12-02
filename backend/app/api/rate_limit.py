from collections import defaultdict, deque
import threading
import time

from fastapi import HTTPException, Request


def extract_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


class SlidingWindowRateLimiter:
    """In-memory sliding-window IP rate limiter (proxy-aware via X-Forwarded-For)."""

    def __init__(self, max_requests: int, window_seconds: int = 3600) -> None:
        self.max_requests = max(1, max_requests)
        self.window_seconds = window_seconds
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, request: Request) -> None:
        ip = extract_client_ip(request)
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits[ip]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                raise HTTPException(
                    status_code=429,
                    detail="Muitas requisições em pouco tempo. Aguarde alguns minutos e tente novamente.",
                )
            bucket.append(now)
