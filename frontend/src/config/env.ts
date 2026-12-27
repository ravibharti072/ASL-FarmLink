const explicitApiUrl = process.env.NEXT_PUBLIC_API_URL;

export const env = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? "ASL FarmLink",
  // Empty string in the browser enables same-origin requests via Next.js rewrites
  // (avoids Windows localhost IPv6 ::1 fallback delays and CORS preflights).
  apiUrl: explicitApiUrl ?? "http://127.0.0.1:8000",
  apiV1Prefix: process.env.NEXT_PUBLIC_API_V1_PREFIX ?? "/api/v1",
  defaultTimezone: process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE ?? "Asia/Kolkata",
} as const;

export function getApiBaseUrl(): string {
  const prefix = env.apiV1Prefix.startsWith("/")
    ? env.apiV1Prefix
    : `/${env.apiV1Prefix}`;
  if (!explicitApiUrl && typeof window !== "undefined") {
    return prefix;
  }
  const base = env.apiUrl.replace(/\/+$/, "");
  return `${base}${prefix}`;
}
