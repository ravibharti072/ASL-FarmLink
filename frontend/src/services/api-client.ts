import { getApiBaseUrl } from "@/config/env";
import type { ApiErrorResponse } from "@/types/api";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string | null;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      details?: unknown;
      requestId?: string | null;
    },
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = options.status;
    this.code = options.code ?? "API_ERROR";
    this.details = options.details;
    this.requestId = options.requestId;
  }
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  timeoutMs?: number;
}

function getCookieValue(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${name}=`));
  if (!match) return null;
  try {
    return decodeURIComponent(match.split("=").slice(1).join("="));
  } catch {
    return null;
  }
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const NO_REFRESH_PATHS = new Set([
  "/auth/login",
  "/auth/refresh",
  "/auth/logout",
  "/auth/otp/request",
  "/auth/otp/verify",
  "/auth/mfa/verify",
  "/auth/mfa/setup",
  "/auth/mfa/activate",
]);

let inflightRefresh: Promise<boolean> | null = null;

async function performRefresh(initialCsrfToken: string): Promise<boolean> {
  // If another browser tab rotated the session while we waited for the lock,
  // the CSRF & HttpOnly access cookies have already been updated — skip duplicate refresh.
  const latestCsrf = getCookieValue("asl_csrf_token");
  if (!latestCsrf) return false;
  if (latestCsrf !== initialCsrfToken) return true;

  const refreshController = new AbortController();
  const refreshTimeout = setTimeout(() => refreshController.abort(), 5000);
  try {
    const res = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      signal: refreshController.signal,
      headers: {
        Accept: "application/json",
        "X-CSRF-Token": latestCsrf,
      },
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(refreshTimeout);
  }
}

async function tryRefreshSession(): Promise<boolean> {
  const csrfToken = getCookieValue("asl_csrf_token");
  if (!csrfToken) return false;
  if (!inflightRefresh) {
    inflightRefresh = (async () => {
      try {
        if (typeof navigator !== "undefined" && navigator.locks?.request) {
          return await navigator.locks.request("asl_farmlink_auth_refresh", () =>
            performRefresh(csrfToken),
          );
        }
        return await performRefresh(csrfToken);
      } finally {
        inflightRefresh = null;
      }
    })();
  }
  return inflightRefresh;
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
  _retried = false,
): Promise<T> {
  const { body, headers, timeoutMs = 8000, method = "GET", signal: callerSignal, ...rest } = options;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort();
    } else {
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;
  const upperMethod = method.toUpperCase();
  const csrfToken = MUTATING_METHODS.has(upperMethod)
    ? getCookieValue("asl_csrf_token")
    : null;

  try {
    const isRawBody =
      body instanceof FormData ||
      body instanceof Blob ||
      body instanceof URLSearchParams ||
      typeof body === "string";
    const serializedBody: BodyInit | undefined =
      body === undefined
        ? undefined
        : isRawBody
          ? (body as BodyInit)
          : JSON.stringify(body);
    const response = await fetch(url, {
      ...rest,
      method: upperMethod,
      credentials: "include",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(body !== undefined && !isRawBody ? { "Content-Type": "application/json" } : {}),
        ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        ...headers,
      },
      body: serializedBody,
    });

    const contentType = response.headers.get("content-type") ?? "";
    const isJson = contentType.includes("application/json");
    const payload = isJson ? ((await response.json()) as unknown) : null;

    if (!response.ok) {
      if (
        response.status === 401 &&
        !_retried &&
        !NO_REFRESH_PATHS.has(normalizedPath.split("?")[0] ?? "")
      ) {
        const refreshed = await tryRefreshSession();
        if (refreshed) {
          return request<T>(path, options, true);
        }
      }
      const errPayload = payload as Partial<ApiErrorResponse> | null;
      throw new ApiClientError(
        errPayload?.error?.message ?? `Request failed with status ${response.status}`,
        {
          status: response.status,
          code: errPayload?.error?.code ?? `HTTP_${response.status}`,
          details: errPayload?.error?.details,
          requestId: errPayload?.request_id ?? response.headers.get("X-Request-ID"),
        },
      );
    }

    return payload as T;
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      if (callerSignal?.aborted) {
        throw new ApiClientError("Request was cancelled.", {
          status: 0,
          code: "ABORTED",
        });
      }
      throw new ApiClientError("Request timed out while contacting backend.", {
        status: 0,
        code: "TIMEOUT",
      });
    }
    throw new ApiClientError(
      error instanceof Error ? error.message : "Unable to reach backend service.",
      {
        status: 0,
        code: "NETWORK_ERROR",
      },
    );
  } finally {
    clearTimeout(timeout);
    if (callerSignal) {
      callerSignal.removeEventListener("abort", onCallerAbort);
    }
  }
}

export const apiClient = {
  get: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "POST", body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "PUT", body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "PATCH", body }),
  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "DELETE" }),
};
