"""Small in-process rate limiter for sensitive authentication endpoints."""

from collections import defaultdict, deque
from threading import Lock
from time import monotonic
from weakref import WeakSet

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware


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

    async def dispatch(self, request: Request, call_next):
        rule = self.limits.get(request.url.path)
        if rule and request.method == "POST":
            maximum, window = rule
            client_ip = request.client.host if request.client else "unknown"
            key = (request.url.path, client_ip)
            now = monotonic()

            with self._lock:
                attempts = self._attempts[key]

                while attempts and now - attempts[0] >= window:
                    attempts.popleft()

                if len(attempts) >= maximum:
                    return JSONResponse(
                        status_code=429,
                        content={"detail": "Too many attempts. Try again later."},
                        headers={"Retry-After": str(window)},
                    )

                attempts.append(now)

        return await call_next(request)
