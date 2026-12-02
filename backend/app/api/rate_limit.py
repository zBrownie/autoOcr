from collections import defaultdict, deque
import threading
import time

from fastapi import HTTPException, Request

MAX_TRACKED_IPS = 10_000


def extract_client_ip(request: Request, trusted_proxies: set[str] | None = None) -> str:
    peer = request.client.host if (request.client and request.client.host) else "unknown"
    if trusted_proxies and peer in trusted_proxies:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
            for hop in reversed(hops):
                if hop not in trusted_proxies:
                    return hop
    return peer


class SlidingWindowRateLimiter:
    """In-memory sliding-window IP rate limiter with trusted-proxy validation and bounded memory."""

    def __init__(
        self,
        max_requests: int,
        window_seconds: int = 3600,
        trusted_proxies: list[str] | set[str] | None = None,
        max_tracked_ips: int = MAX_TRACKED_IPS,
    ) -> None:
        self.max_requests = max(1, max_requests)
        self.window_seconds = window_seconds
        self.trusted_proxies: set[str] = set(trusted_proxies or ())
        self.max_tracked_ips = max(100, max_tracked_ips)
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def _prune_expired_keys(self, cutoff: float) -> None:
        empty_keys = [
            key
            for key, bucket in self._hits.items()
            if not bucket or bucket[-1] < cutoff
        ]
        for key in empty_keys:
            self._hits.pop(key, None)

    def check(self, request: Request) -> None:
        ip = extract_client_ip(request, trusted_proxies=self.trusted_proxies or None)
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            if len(self._hits) >= self.max_tracked_ips:
                self._prune_expired_keys(cutoff)
                if len(self._hits) >= self.max_tracked_ips and ip not in self._hits:
                    oldest_key = next(iter(self._hits))
                    self._hits.pop(oldest_key, None)
            bucket = self._hits[ip]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                raise HTTPException(
                    status_code=429,
                    detail="Muitas requisições em pouco tempo. Aguarde alguns minutos e tente novamente.",
                )
            bucket.append(now)
