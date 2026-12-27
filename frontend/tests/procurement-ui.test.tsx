import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import DailyDemandPlanningPage from "@/app/admin/procurement/page";
import PurchaseOrdersListPage from "@/app/admin/procurement/purchase-orders/page";
import { ToastProvider } from "@/components/ui/toast";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/procurement",
}));

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    isLoading: false,
    isAuthenticated: true,
    user: { id: "u1", full_name: "Procurement Mgr", account_category: "internal_staff" },
    hasPermission: () => true,
  }),
}));

vi.mock("@/components/shared/route-guard", () => ({
  RouteGuard: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/layouts/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/services/farmers.service", () => ({
  farmersService: {
    list: vi.fn().mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, page_size: 100, total_items: 0, total_pages: 1 },
    }),
    getDetail: vi.fn().mockResolvedValue({ pickup_address: "" }),
  },
}));

vi.mock("@/services/products.service", () => ({
  productsService: {
    list: vi.fn().mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, page_size: 100, total_items: 0, total_pages: 1 },
    }),
  },
}));

vi.mock("@/services/procurement.service", () => ({
  procurementService: {
    getDailyDemand: vi.fn().mockResolvedValue({
      target_date: "2026-12-08",
      total_products: 1,
      total_shortage_items: 1,
      total_estimated_cost: "1000.00",
      items: [
        {
          product_id: "p1",
          product_code: "PRD-00001",
          product_name: "Potato",
          hindi_name: "आलू",
          unit: "kg",
          customer_demand: "50.000",
          adjusted_demand: null,
          adjustment_reason: null,
          effective_demand: "50.000",
          available_inventory: "0.000",
          confirmed_procurement_qty: "0.000",
          pending_procurement_qty: "0.000",
          remaining_shortage: "50.000",
          reference_purchase_price: "20.00",
          estimated_procurement_cost: "1000.00",
          confirmed_order_count: 2,
        },
      ],
    }),
    listPurchaseOrders: vi.fn().mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, page_size: 50, total_items: 0, total_pages: 1 },
    }),
  },
}));

describe("Demand Consolidation & Farmer Procurement (MVP) UI", () => {
  it("renders Daily Demand Planning with shortage row", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <DailyDemandPlanningPage />
        </ToastProvider>
      </QueryClientProvider>
    );
    expect(screen.getByText("Procurement")).toBeInTheDocument();
    expect(await screen.findByText(/Potato \(आलू\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New Purchase Order" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("renders Farmer Purchase Orders listing", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PurchaseOrdersListPage />
      </QueryClientProvider>
    );
    expect(screen.getByText("Farmer Purchase Orders")).toBeInTheDocument();
  });
});
