import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppProviders } from "@/components/providers/app-providers";
import { CustomerForm } from "@/features/customers/customer-form";
import { authService } from "@/services/auth.service";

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

describe("Customer Management (MVP) UI", () => {
  it("validates required fields and toggles credit fields", async () => {
    vi.spyOn(authService, "me").mockResolvedValue(null as never);
    const onSubmit = vi.fn();

    renderWithProviders(
      <CustomerForm submitLabel="Register Customer" onSubmit={onSubmit} />,
    );

    // Credit limit hidden initially (immediate payment terms)
    expect(screen.queryByLabelText("Credit Limit (INR)")).not.toBeInTheDocument();

    // Switching payment terms to credit reveals credit limit & due days
    fireEvent.click(screen.getByLabelText("Payment Terms"));
    const creditOption = await screen.findByRole("option", { name: "Credit" });
    fireEvent.click(creditOption);
    await waitFor(() => {
      expect(screen.getByLabelText("Credit Limit (INR)")).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Payment Due Days")).toBeInTheDocument();

    // Empty submit triggers validation
    fireEvent.click(screen.getByRole("button", { name: "Register Customer" }));
    await waitFor(() => {
      expect(screen.getByText("Business name is required")).toBeInTheDocument();
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
