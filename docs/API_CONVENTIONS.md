# API Conventions — ASL FarmLink

## Versioning & Base Path

- All REST endpoints are versioned under `/api/v1/`.
- OpenAPI documentation is available at `/docs` and `/redoc` in non-production environments and disabled in `production`.

## Standard Response Envelopes

### Success Envelope (`APIResponse[T]`)
```json
{
  "success": true,
  "data": {},
  "request_id": "uuid-v4"
}
```

### Error Envelope (`ErrorResponse`)
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": []
  },
  "request_id": "uuid-v4"
}
```

## Health & Readiness Endpoints

- `GET /api/v1/health`: Lightweight liveness probe (returns `200 OK`).
- `GET /api/v1/ready`: Dependency readiness probe verifying PostgreSQL (`SELECT 1`) and Redis (`PING`). Returns `200 OK` when ready or `503 Service Unavailable` when degraded.

## Request Identification

Every request receives an `X-Request-ID` header (echoed if provided, or generated as UUIDv4) and is included in structured logs and error responses.
