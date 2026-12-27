"""Security headers, Cache-Control, and explicit Origin guard middleware."""

from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response
from starlette.types import ASGIApp

from app.core.security import SECURITY_HEADERS

_MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Inject baseline HTTP security headers, API no-store caching, and Origin protection."""

    def __init__(
        self,
        app: ASGIApp,
        *,
        allowed_origins: list[str] | None = None,
        api_prefix: str = "/api/v1",
    ) -> None:
        super().__init__(app)
        self.allowed_origins = frozenset(o.rstrip("/") for o in (allowed_origins or []) if o)
        self.api_prefix = api_prefix

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        # Explicit Origin allowlist check on mutating browser requests (ASL-Eats parity)
        if request.method in _MUTATING_METHODS and self.allowed_origins:
            origin = request.headers.get("origin")
            if origin and origin.rstrip("/") not in self.allowed_origins:
                response: Response = JSONResponse(
                    status_code=403,
                    content={
                        "success": False,
                        "error": {
                            "code": "UNTRUSTED_ORIGIN",
                            "message": "Untrusted browser origin.",
                        },
                    },
                )
                for header_name, header_value in SECURITY_HEADERS.items():
                    response.headers.setdefault(header_name, header_value)
                response.headers["Cache-Control"] = "no-store"
                return response

        response = await call_next(request)
        for header_name, header_value in SECURITY_HEADERS.items():
            response.headers.setdefault(header_name, header_value)
        if request.url.path.startswith(self.api_prefix):
            response.headers["Cache-Control"] = "no-store"
        return response
