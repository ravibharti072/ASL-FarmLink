export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorDetail;
  request_id?: string | null;
}

export interface HealthResponse {
  status: "ok";
  service: string;
  version: string;
  environment: string;
  timestamp_utc: string;
  business_timezone: string;
}

export interface DependencyCheck {
  status: "up" | "down";
  latency_ms?: number | null;
  detail?: string | null;
}

export interface ReadinessResponse {
  status: "ready" | "degraded";
  service: string;
  version: string;
  environment: string;
  timestamp_utc: string;
  dependencies: Record<string, DependencyCheck>;
}
