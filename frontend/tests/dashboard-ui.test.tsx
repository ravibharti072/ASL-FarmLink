import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { Sprout } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

import { AppProviders } from "@/components/providers/app-providers";
import { KpiCard } from "@/components/shared/kpi-card";
import { NotificationBell } from "@/components/shared/notification-bell";
import { authService } from "@/services/auth.service";
import { systemService } from "@/services/system.service";

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AppProviders>{ui}</AppProviders>
    </QueryClientProvider>,
  );
}

describe("Phase 03 Dashboard & Notifications UI", () => {
  it("renders KpiCard with label, value, and helper text", () => {
    renderWithProviders(
      <KpiCard
        label="Active Farmers"
        value={42}
        icon={Sprout}
        helperText="12 produce listings"
      />,
    );
    expect(screen.getByText("Active Farmers")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("12 produce listings")).toBeInTheDocument();
  });

  it("renders NotificationBell unread count badge", async () => {
    vi.spyOn(authService, "me").mockResolvedValue({
      id: "u1",
      full_name: "Admin",
      email: "admin@aslfarmlink.local",
      mobile_number: null,
      account_category: "platform_admin",
      status: "active",
      preferred_language: "en",
      email_verified: true,
      mobile_verified: false,
      is_mfa_enforced: true,
      mfa_enabled: true,
      mfa_verified: true,
      roles: ["super_admin"],
      permissions: ["users.read"],
      scopes: [],
    });

    vi.spyOn(systemService, "listNotifications").mockResolvedValue({
      unread_count: 3,
      items: [],
    });

    renderWithProviders(<NotificationBell />);

    await waitFor(() => {
      expect(screen.getByText("3")).toBeInTheDocument();
    });
  });
});
