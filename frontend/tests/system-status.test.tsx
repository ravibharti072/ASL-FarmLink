import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SystemStatusPanel } from "@/features/system-health/system-status-panel";
import { healthService } from "@/services/health.service";

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

describe("SystemStatusPanel", () => {
  it("renders live backend, Postgres, and Redis status", async () => {
    vi.spyOn(healthService, "getLiveness").mockResolvedValue({
      status: "ok",
      service: "ASL FarmLink",
      version: "0.1.0",
      environment: "development",
      timestamp_utc: "2026-12-06T12:00:00Z",
      business_timezone: "Asia/Kolkata",
    });

    vi.spyOn(healthService, "getReadiness").mockResolvedValue({
      status: "ready",
      service: "ASL FarmLink",
      version: "0.1.0",
      environment: "development",
      timestamp_utc: "2026-12-06T12:00:00Z",
      dependencies: {
        postgres: { status: "up", latency_ms: 1.5, detail: null },
        redis: { status: "up", latency_ms: 0.9, detail: null },
      },
    });

    renderWithQuery(<SystemStatusPanel />);

    await waitFor(() => {
      expect(screen.getByText("Connected")).toBeInTheDocument();
    });
    expect(screen.getByText(/ASL FarmLink v0\.1\.0/)).toBeInTheDocument();
    expect(screen.getByText(/Latency: 1\.5 ms/)).toBeInTheDocument();
    expect(screen.getByText(/Latency: 0\.9 ms/)).toBeInTheDocument();
  });

  it("renders error state when backend is unreachable", async () => {
    vi.spyOn(healthService, "getLiveness").mockRejectedValue(
      new Error("Network error"),
    );
    vi.spyOn(healthService, "getReadiness").mockRejectedValue(
      new Error("Network error"),
    );

    renderWithQuery(<SystemStatusPanel />);

    await waitFor(
      () => {
        expect(screen.getByText("Backend Unreachable")).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
  });
});
