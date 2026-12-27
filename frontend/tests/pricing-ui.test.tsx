import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import PricingPage from "@/app/admin/pricing/page";
import { computeLiveMarginPreview } from "@/features/pricing/pricing-utils";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/pricing",
}));

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    isLoading: false,
    isAuthenticated: true,
    user: { id: "u1", full_name: "Admin", account_category: "platform_admin" },
    hasPermission: () => true,
  }),
}));

vi.mock("@/components/shared/route-guard", () => ({
  RouteGuard: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/layouts/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/services/pricing.service", () => ({
  pricingService: {
    getWorkspace: vi.fn().mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, page_size: 100, total_items: 0, total_pages: 1 },
    }),
    listMarketRates: vi.fn().mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, page_size: 50, total_items: 0, total_pages: 1 },
    }),
    listHistory: vi.fn().mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, page_size: 50, total_items: 0, total_pages: 1 },
    }),
  },
}));

describe("Pricing Engine & Market Price Management (MVP)", () => {
  it("computes exact farmer benefit, customer savings, wastage-adjusted cost, and margin", () => {
    const res = computeLiveMarginPreview({
      purchasePrice: 22,
      sellingPrice: 36,
      operatingCost: 2,
      wastagePercent: 10,
      minMarginPercent: 15,
      farmerExistingPrice: 20,
      customerExistingPrice: 40,
    });
    expect(res.farmerBenefitRs).toBe(2);
    expect(res.farmerBenefitPercent).toBe(10);
    expect(res.customerSavingsRs).toBe(4);
    expect(res.customerSavingsPercent).toBe(10);
    expect(res.estimatedCostPerUnit).toBe(26.44);
    expect(res.contributionPerUnit).toBe(9.56);
    expect(res.contributionMarginPercent).toBe(26.56);
    expect(res.isNegativeMargin).toBe(false);
    expect(res.isBelowMinMargin).toBe(false);
  });

  it("flags negative and below-minimum margins", () => {
    const res = computeLiveMarginPreview({
      purchasePrice: 30,
      sellingPrice: 28,
      operatingCost: 2,
      wastagePercent: 10,
      minMarginPercent: 10,
      farmerExistingPrice: 25,
      customerExistingPrice: 35,
    });
    expect(res.isNegativeMargin).toBe(true);
    expect(res.isBelowMinMargin).toBe(true);
  });

  it("renders the three pricing management sections", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PricingPage />
      </QueryClientProvider>
    );
    expect(screen.getByRole("button", { name: "Daily Market Rates" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Purchase and Selling Prices" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Price History" })).toBeInTheDocument();
  });
});
