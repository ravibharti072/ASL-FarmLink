import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppShell } from "@/components/layouts/app-shell";
import { AppProviders } from "@/components/providers/app-providers";
import { RouteGuard } from "@/components/shared/route-guard";
import { OtpLoginForm } from "@/features/auth/otp-login-form";
import { PasswordLoginForm } from "@/features/auth/password-login-form";
import { ApiClientError } from "@/services/api-client";
import { authService } from "@/services/auth.service";

const pushMock = vi.fn();
const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  usePathname: () => "/admin/users",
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

describe("Frontend Auth & RBAC", () => {
  it("validates login form and displays backend error message", async () => {
    vi.spyOn(authService, "me").mockRejectedValue(
      new ApiClientError("Unauthorized", { status: 401 }),
    );
    vi.spyOn(authService, "login").mockRejectedValue(
      new ApiClientError("Invalid credentials.", { status: 401 }),
    );

    renderWithProviders(<PasswordLoginForm />);

    // Empty submit shows Zod validation errors
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));
    await waitFor(() => {
      expect(screen.getByText("Enter your username")).toBeInTheDocument();
    });

    // Valid inputs call authService.login and show API error
    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: "admin@aslfarmlink.local" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "WrongPass#123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid credentials.");
    });
  });

  it("renders Hindi OTP interface and transitions to OTP verification step", async () => {
    vi.spyOn(authService, "me").mockRejectedValue(
      new ApiClientError("Unauthorized", { status: 401 }),
    );
    vi.spyOn(authService, "requestOtp").mockResolvedValue({
      message: "OTP sent.",
      expires_in_seconds: 300,
    });

    renderWithProviders(<OtpLoginForm language="hi" largeControls />);

    fireEvent.change(screen.getByLabelText("पंजीकृत मोबाइल नंबर"), {
      target: { value: "+919876543210" },
    });
    fireEvent.click(screen.getByRole("button", { name: "ओटीपी भेजें" }));

    await waitFor(() => {
      expect(screen.getByLabelText("6-अंकों का सत्यापन कोड (OTP)")).toBeInTheDocument();
    });
  });

  it("hides unauthorized admin links and shows authorized links in AppShell", async () => {
    vi.spyOn(authService, "me").mockResolvedValue({
      id: "u1",
      full_name: "Farmer Ramesh",
      email: null,
      mobile_number: "+919876543210",
      account_category: "farmer",
      status: "active",
      preferred_language: "hi",
      email_verified: false,
      mobile_verified: true,
      is_mfa_enforced: false,
      mfa_enabled: false,
      mfa_verified: true,
      roles: ["farmer"],
      permissions: ["procurement.read"],
      scopes: [],
    });

    renderWithProviders(
      <AppShell>
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Farmer Ramesh").length).toBeGreaterThan(0);
    });
    expect(screen.getByRole("link", { name: "Procurement" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "System & Developer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Users" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Audit Logs" })).not.toBeInTheDocument();
  });

  it("redirects unauthorized users in RouteGuard", async () => {
    replaceMock.mockClear();
    vi.spyOn(authService, "me").mockResolvedValue({
      id: "u2",
      full_name: "Buyer",
      email: "buyer@hotel.local",
      mobile_number: null,
      account_category: "customer",
      status: "active",
      preferred_language: "en",
      email_verified: true,
      mobile_verified: false,
      is_mfa_enforced: false,
      mfa_enabled: false,
      mfa_verified: true,
      roles: ["customer"],
      permissions: ["orders.read"],
      scopes: [],
    });

    renderWithProviders(
      <RouteGuard requiredPermissions={["users.read"]}>
        <div>Secret Admin</div>
      </RouteGuard>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/unauthorized");
    });
    expect(screen.queryByText("Secret Admin")).not.toBeInTheDocument();
  });
});
