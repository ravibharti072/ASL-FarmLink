import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import AdminOrdersPage from "@/app/admin/orders/page";
import CustomerCataloguePage from "@/app/customer/page";
import { ToastProvider } from "@/components/ui/toast";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/customer",
}));

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    isLoading: false,
    isAuthenticated: true,
    user: { id: "u1", full_name: "Buyer", account_category: "customer" },
    hasPermission: () => true,
    logout: vi.fn(),
  }),
}));

vi.mock("@/components/shared/route-guard", () => ({
  RouteGuard: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/layouts/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/services/products.service", () => ({
  productsService: {
    listCategories: vi.fn().mockResolvedValue([]),
    list: vi.fn().mockResolvedValue({
      success: true,
      data: [
        {
          id: "p1",
          product_code: "PRD-00001",
          name: "Onion",
          hindi_name: "प्याज",
          category_id: "c1",
          category_name: "Vegetables",
          base_unit: "kg",
          status: "active",
          image_url: null,
          alternative_names: [],
          current_selling_price: "35.00",
          current_purchase_price: null,
          created_at: "2026-12-07T00:00:00Z",
        },
      ],
      meta: { page: 1, page_size: 100, total_items: 1, total_pages: 1 },
    }),
  },
}));

vi.mock("@/services/orders.service", () => ({
  ordersService: {
    listOrders: vi.fn().mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, page_size: 50, total_items: 0, total_pages: 1 },
    }),
  },
}));

describe("Customer Portal & Order Management (MVP) UI", () => {
  it("renders active priced products in Customer Catalogue", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <CustomerCataloguePage />
      </QueryClientProvider>
    );
    expect(screen.getByText("Fresh Produce Catalogue")).toBeInTheDocument();
    expect(await screen.findByText("Onion")).toBeInTheDocument();
    expect(screen.getByText("₹35.00")).toBeInTheDocument();
  });

  it("renders Admin Customer Orders page", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <AdminOrdersPage />
        </ToastProvider>
      </QueryClientProvider>
    );
    expect(screen.getByText("Customer Orders")).toBeInTheDocument();
    expect(screen.getByText("Order directory")).toBeInTheDocument();
  });
});
