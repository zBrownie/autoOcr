from typing import Any

from app.ports.repository import SessionRepository
from app.ports.storage import FileStorage


class CleanupService:
    """Deletes expired sessions (TTL 24h) and orphan disk directories."""

    def __init__(
        self,
        repo: SessionRepository,
        storage: FileStorage,
        ttl_hours: int = 24,
        queue: Any | None = None,
    ) -> None:
        self.repo = repo
        self.storage = storage
        self.ttl_hours = ttl_hours
        self.queue = queue

    def run_once(self) -> dict[str, int]:
        expired_ids = self.repo.delete_expired_sessions(self.ttl_hours)
        for sid in expired_ids:
            if self.queue is not None and hasattr(self.queue, "cancel_session"):
                self.queue.cancel_session(sid, wait=True)
            self.storage.delete_session_files(sid)
        active_ids = self.repo.list_active_session_ids()
        orphans = self.storage.cleanup_orphan_dirs(active_ids)
        return {"expired_sessions": len(expired_ids), "orphan_dirs": orphans}
