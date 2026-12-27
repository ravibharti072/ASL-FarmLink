import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const backendInternalUrl = (
  process.env.BACKEND_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const apiV1Prefix = process.env.NEXT_PUBLIC_API_V1_PREFIX ?? "/api/v1";
const normalizedPrefix = apiV1Prefix.startsWith("/") ? apiV1Prefix : `/${apiV1Prefix}`;

export default function createNextConfig(phase: string): NextConfig {
  const isDevServer = phase === PHASE_DEVELOPMENT_SERVER;

  return {
    // Isolate dev server artifacts from `next build` so running both never corrupts `.next`.
    distDir: isDevServer ? ".next-dev" : ".next",
    reactStrictMode: true,
    poweredByHeader: false,
    devIndicators: false,
    experimental: {
      optimizePackageImports: [
        "lucide-react",
        "@radix-ui/react-dialog",
        "@radix-ui/react-dropdown-menu",
        "@radix-ui/react-select",
      ],
    },
    async headers() {
      const baseHeaders = [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "geolocation=(), microphone=(), camera=()" },
        {
          key: "Content-Security-Policy",
          value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
        },
      ];
      if (process.env.NODE_ENV === "production") {
        baseHeaders.push({
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        });
      }
      return [
        {
          source: "/(.*)",
          headers: baseHeaders,
        },
        {
          source: "/reset-password",
          headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
        },
        {
          source: "/invitations/accept",
          headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
        },
      ];
    },
    async rewrites() {
      // Only proxy when no separate public API origin is forced.
      if (process.env.NEXT_PUBLIC_API_URL) {
        return [];
      }
      return [
        {
          source: `${normalizedPrefix}/:path*`,
          destination: `${backendInternalUrl}${normalizedPrefix}/:path*`,
        },
      ];
    },
  };
}
