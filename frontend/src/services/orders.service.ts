import { apiClient } from "@/services/api-client";
import type {
  CustomerPortalProfile,
  DailyOrderSummary,
  OrderDetail,
  OrderPaymentMethod,
  OrderSource,
  OrderSummaryItem,
} from "@/types/order";
import type { PaginatedPricingResponse } from "@/types/pricing";

export const ordersService = {
  listOrders: (params: {
    customer_id?: string;
    delivery_date?: string;
    source?: string;
    status?: string;
    search?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.customer_id) qs.set("customer_id", params.customer_id);
    if (params.delivery_date) qs.set("delivery_date", params.delivery_date);
    if (params.source) qs.set("source", params.source);
    if (params.status) qs.set("status", params.status);
    if (params.search) qs.set("search", params.search);
    qs.set("page", String(params.page ?? 1));
    qs.set("page_size", String(params.page_size ?? 20));
    return apiClient.get<PaginatedPricingResponse<OrderSummaryItem>>(`/orders?${qs.toString()}`);
  },

  getOrder: (id: string) => apiClient.get<OrderDetail>(`/orders/${id}`),

  createOrder: (payload: {
    customer_id?: string;
    source?: OrderSource;
    items: { product_id: string; quantity: string }[];
    requested_delivery_date: string;
    requested_delivery_time?: string | null;
    delivery_address?: string | null;
    payment_method?: OrderPaymentMethod;
    discount_amount?: string;
    delivery_charges?: string;
    customer_notes?: string | null;
    cutoff_overridden?: boolean;
    cutoff_override_reason?: string | null;
    idempotency_key?: string;
  }) => apiClient.post<OrderDetail>("/orders", payload),

  updatePendingOrder: (
    id: string,
    payload: {
      items?: { product_id: string; quantity: string }[];
      requested_delivery_date?: string;
      requested_delivery_time?: string | null;
      delivery_address?: string;
      payment_method?: OrderPaymentMethod;
      discount_amount?: string;
      delivery_charges?: string;
      customer_notes?: string | null;
    }
  ) => apiClient.patch<OrderDetail>(`/orders/${id}`, payload),

  transitionOrder: (
    id: string,
    payload: {
      to_status: "confirmed" | "processing" | "packed" | "dispatched" | "delivered" | "cancelled";
      reason?: string;
    }
  ) => apiClient.post<OrderDetail>(`/orders/${id}/transition`, payload),

  getDailySummary: (targetDate?: string) => {
    const qs = targetDate ? `?target_date=${encodeURIComponent(targetDate)}` : "";
    return apiClient.get<DailyOrderSummary>(`/orders/daily-summary${qs}`);
  },

  getPortalProfile: () => apiClient.get<CustomerPortalProfile>("/customer-portal/profile"),

  updatePortalProfile: (payload: {
    delivery_address?: string;
    preferred_delivery_time?: string | null;
    delivery_instructions?: string | null;
    preferred_payment_method?: OrderPaymentMethod;
  }) => apiClient.patch<CustomerPortalProfile>("/customer-portal/profile", payload),
};
