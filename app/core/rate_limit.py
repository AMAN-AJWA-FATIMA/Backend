"""Shared PostgreSQL rate limiter with an in-memory test fallback."""

from collections import defaultdict, deque
from threading import Lock
from time import monotonic
from weakref import WeakSet

from fastapi import Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.database import engine, get_db


class SensitiveEndpointRateLimitMiddleware(BaseHTTPMiddleware):
    limits = {"/auth/login": (5, 60), "/family/link": (5, 60)}
    _instances = WeakSet()

    def __init__(self, app):
        super().__init__(app)
        self._attempts = defaultdict(deque)
        self._lock = Lock()
        self._instances.add(self)

    def reset(self):
        with self._lock:
            self._attempts.clear()

    @classmethod
    def reset_all(cls):
        for instance in list(cls._instances):
            instance.reset()

    def _check_memory(self, path, client_ip, maximum, window):
        key = (path, client_ip)
        now = monotonic()

        with self._lock:
            attempts = self._attempts[key]

            while attempts and now - attempts[0] >= window:
                attempts.popleft()

            if len(attempts) >= maximum:
                return False

            attempts.append(now)
            return True

    @staticmethod
    def _check_postgres(path, client_ip, maximum, window):
        lock_key = f"{path}:{client_ip}"

        with engine.begin() as connection:
            connection.execute(
                text("SELECT pg_advisory_xact_lock(hashtextextended(:lock_key, 0))"),
                {"lock_key": lock_key},
            )

            connection.execute(
                text(
                    """
                    DELETE FROM rate_limit_attempts
                    WHERE endpoint = :endpoint
                      AND client_ip = :client_ip
                      AND attempted_at < (
                          now() - (:window * interval '1 second')
                      )
                    """
                ),
                {
                    "endpoint": path,
                    "client_ip": client_ip,
                    "window": window,
                },
            )

            count = connection.execute(
                text(
                    """
                    SELECT count(*)
                    FROM rate_limit_attempts
                    WHERE endpoint = :endpoint
                      AND client_ip = :client_ip
                    """
                ),
                {"endpoint": path, "client_ip": client_ip},
            ).scalar_one()

            if count >= maximum:
                return False

            connection.execute(
                text(
                    """
                    INSERT INTO rate_limit_attempts (endpoint, client_ip)
                    VALUES (:endpoint, :client_ip)
                    """
                ),
                {"endpoint": path, "client_ip": client_ip},
            )

        return True

    async def dispatch(self, request: Request, call_next):
        rule = self.limits.get(request.url.path)

        if rule and request.method == "POST":
            maximum, window = rule
            client_ip = request.client.host if request.client else "unknown"

            # Tests override get_db with an isolated SQLite session.
            # Keep their rate-limit state isolated and in memory.
            use_memory = (
                get_db in request.app.dependency_overrides
                or engine.dialect.name != "postgresql"
            )

            if use_memory:
                allowed = self._check_memory(
                    request.url.path, client_ip, maximum, window
                )
            else:
                try:
                    allowed = self._check_postgres(
                        request.url.path, client_ip, maximum, window
                    )
                except SQLAlchemyError:
                    # Do not silently disable protection if PostgreSQL fails.
                    return JSONResponse(
                        status_code=503,
                        content={"detail": "Rate limiting temporarily unavailable."},
                    )

            if not allowed:
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too many attempts. Try again later."},
                    headers={"Retry-After": str(window)},
                )

        return await call_next(request)
