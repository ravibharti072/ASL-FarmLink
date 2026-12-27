import { apiClient } from "@/services/api-client";
import type { PaginatedPricingResponse } from "@/types/pricing";
import type {
  DemandConsolidation,
  FarmerCandidate,
  PurchaseOrderDetail,
  PurchaseOrderSummary,
} from "@/types/procurement";

export const procurementService = {
  getDailyDemand: (targetDate?: string) => {
    const qs = targetDate ? `?target_date=${encodeURIComponent(targetDate)}` : "";
    return apiClient.get<DemandConsolidation>(`/procurement/demand${qs}`);
  },

  adjustDemand: (payload: {
    target_date: string;
    product_id: string;
    adjusted_quantity: string;
    reason: string;
  }) => apiClient.put<DemandConsolidation>("/procurement/demand/adjust", payload),

  getFarmerCandidates: (productId: string) =>
    apiClient.get<FarmerCandidate[]>(
      `/procurement/farmer-candidates?product_id=${encodeURIComponent(productId)}`
    ),

  listPurchaseOrders: (params: {
    farmer_id?: string;
    demand_date?: string;
    status?: string;
    farmer_response?: string;
    search?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.farmer_id) qs.set("farmer_id", params.farmer_id);
    if (params.demand_date) qs.set("demand_date", params.demand_date);
    if (params.status) qs.set("status", params.status);
    if (params.farmer_response) qs.set("farmer_response", params.farmer_response);
    if (params.search) qs.set("search", params.search);
    qs.set("page", String(params.page ?? 1));
    qs.set("page_size", String(params.page_size ?? 20));
    return apiClient.get<PaginatedPricingResponse<PurchaseOrderSummary>>(
      `/procurement/purchase-orders?${qs.toString()}`
    );
  },

  getPurchaseOrder: (id: string) =>
    apiClient.get<PurchaseOrderDetail>(`/procurement/purchase-orders/${id}`),

  createPurchaseOrder: (payload: {
    farmer_id: string;
    demand_date: string;
    expected_collection_date: string;
    expected_collection_time?: string | null;
    pickup_address?: string | null;
    items: {
      product_id: string;
      availability_id?: string | null;
      required_quantity: string;
      agreed_purchase_price: string;
    }[];
    send_for_confirmation?: boolean;
    is_manual_stock?: boolean;
    excess_purchase_reason?: string | null;
    notes?: string | null;
  }) => apiClient.post<PurchaseOrderDetail>("/procurement/purchase-orders", payload),

  recordFarmerResponse: (
    poId: string,
    payload: {
      response: "accepted" | "partially_accepted" | "rejected";
      item_confirmations?: { item_id: string; confirmed_quantity: string }[];
      notes?: string | null;
    }
  ) =>
    apiClient.post<PurchaseOrderDetail>(
      `/procurement/purchase-orders/${poId}/farmer-response`,
      payload
    ),

  transitionPurchaseOrder: (
    poId: string,
    payload: {
      to_status:
        | "awaiting_confirmation"
        | "confirmed"
        | "ready_for_collection"
        | "received"
        | "cancelled";
      reason?: string;
    }
  ) =>
    apiClient.post<PurchaseOrderDetail>(`/procurement/purchase-orders/${poId}/transition`, payload),
};
