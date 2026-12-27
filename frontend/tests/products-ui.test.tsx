import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppProviders } from "@/components/providers/app-providers";
import { ProductForm } from "@/features/products/product-form";
import { authService } from "@/services/auth.service";
import { productsService } from "@/services/products.service";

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

describe("Product Management (MVP) UI", () => {
  it("validates required English and Hindi product names", async () => {
    vi.spyOn(authService, "me").mockResolvedValue(null as never);
    vi.spyOn(productsService, "listCategories").mockResolvedValue([
      {
        id: "cat-1",
        name: "Vegetables",
        slug: "vegetables",
        description: null,
        is_active: true,
        created_at: "2026-12-07T00:00:00Z",
      },
    ]);

    const onSubmit = vi.fn();
    renderWithProviders(
      <ProductForm submitLabel="Create Product" onSubmit={onSubmit} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Create Product" }));

    await waitFor(() => {
      expect(screen.getByText("Product name is required")).toBeInTheDocument();
    });
    expect(screen.getByText("Hindi product name is required")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
