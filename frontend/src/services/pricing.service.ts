import { apiClient } from "@/services/api-client";
import type {
  DailyMarketPriceItem,
  PaginatedPricingResponse,
  PricingHistoryItem,
  PricingWorkspaceRow,
  ProductPricingRuleItem,
} from "@/types/pricing";
import type { ProductPriceItem } from "@/types/product";

export const pricingService = {
  getWorkspace: (params: {
    search?: string;
    category_id?: string;
    status?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.category_id) qs.set("category_id", params.category_id);
    if (params.status) qs.set("status", params.status);
    qs.set("page", String(params.page ?? 1));
    qs.set("page_size", String(params.page_size ?? 50));
    return apiClient.get<PaginatedPricingResponse<PricingWorkspaceRow>>(
      `/pricing/workspace?${qs.toString()}`
    );
  },

  listMarketRates: (params: {
    product_id?: string;
    price_date?: string;
    search?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.product_id) qs.set("product_id", params.product_id);
    if (params.price_date) qs.set("price_date", params.price_date);
    if (params.search) qs.set("search", params.search);
    qs.set("page", String(params.page ?? 1));
    qs.set("page_size", String(params.page_size ?? 50));
    return apiClient.get<PaginatedPricingResponse<DailyMarketPriceItem>>(
      `/pricing/market-rates?${qs.toString()}`
    );
  },

  bulkUpsertMarketRates: (
    items: {
      product_id: string;
      price_date: string;
      farmer_existing_price: string;
      mandi_wholesale_price: string;
      customer_existing_price: string;
      market_name: string;
      notes?: string | null;
    }[]
  ) => apiClient.post<DailyMarketPriceItem[]>("/pricing/market-rates/bulk", { items }),

  upsertRule: (
    productId: string,
    payload: {
      target_farmer_benefit_rs: string;
      target_customer_discount_rs: string;
      estimated_operating_cost_per_unit: string;
      estimated_wastage_percent: string;
      min_margin_percent: string;
    }
  ) => apiClient.put<ProductPricingRuleItem>(`/pricing/rules/${productId}`, payload),

  submitBulkProposals: (
    items: {
      product_id: string;
      farmer_purchase_price: string;
      customer_selling_price: string;
      effective_date: string;
      operating_cost_per_unit?: string;
      wastage_percent?: string;
      min_margin_percent?: string;
      is_override?: boolean;
      override_reason?: string | null;
      publish_immediately?: boolean;
    }[]
  ) => apiClient.post<ProductPriceItem[]>("/pricing/proposals/bulk", { items }),

  decidePrice: (priceId: string, payload: { action: "approve" | "reject"; reason?: string }) =>
    apiClient.post<ProductPriceItem>(`/pricing/prices/${priceId}/decision`, payload),

  listHistory: (params: {
    product_id?: string;
    approval_status?: string;
    search?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.product_id) qs.set("product_id", params.product_id);
    if (params.approval_status) qs.set("approval_status", params.approval_status);
    if (params.search) qs.set("search", params.search);
    qs.set("page", String(params.page ?? 1));
    qs.set("page_size", String(params.page_size ?? 50));
    return apiClient.get<PaginatedPricingResponse<PricingHistoryItem>>(
      `/pricing/history?${qs.toString()}`
    );
  },
};
