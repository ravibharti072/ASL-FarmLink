import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppProviders } from "@/components/providers/app-providers";
import { FarmerForm } from "@/features/farmers/farmer-form";
import { FarmerSummaryCard } from "@/features/farmers/farmer-summary-card";
import { authService } from "@/services/auth.service";
import { farmersService } from "@/services/farmers.service";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/farmers",
  useSearchParams: () => new URLSearchParams(),
}));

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

describe("Farmer Management (MVP) UI", () => {
  it("renders live farmer summary counts when user has farmers.read", async () => {
    vi.spyOn(authService, "me").mockResolvedValue({
      id: "u1",
      full_name: "Ops Manager",
      email: "ops@aslfarmlink.local",
      mobile_number: null,
      account_category: "internal_staff",
      status: "active",
      preferred_language: "en",
      email_verified: true,
      mobile_verified: false,
      is_mfa_enforced: false,
      mfa_enabled: false,
      mfa_verified: true,
      roles: ["operations_manager"],
      permissions: ["farmers.read"],
      scopes: [],
    });

    vi.spyOn(farmersService, "getSummary").mockResolvedValue({
      total_farmers: 14,
      active_farmers: 12,
      inactive_farmers: 2,
      total_availability_listings: 27,
    });

    renderWithProviders(<FarmerSummaryCard />);

    await waitFor(() => {
      expect(screen.getByText("14")).toBeInTheDocument();
    });
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("27")).toBeInTheDocument();
  });

  it("validates required farmer fields before submission", async () => {
    vi.spyOn(authService, "me").mockResolvedValue(null as never);
    const onSubmit = vi.fn();

    renderWithProviders(
      <FarmerForm submitLabel="Register Farmer" onSubmit={onSubmit} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Register Farmer" }));

    await waitFor(() => {
      expect(screen.getByText("Farmer name is required")).toBeInTheDocument();
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
