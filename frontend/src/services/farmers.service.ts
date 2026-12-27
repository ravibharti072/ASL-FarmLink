import { apiClient } from "@/services/api-client";
import type { PaginatedResult } from "@/types/auth";
import type {
  FarmerDetail,
  FarmerListItem,
  FarmerSummary,
  FarmerSuppliedProduct,
  FarmerUnit,
  GlobalSearchHit,
  ProduceAvailabilityItem,
} from "@/types/farmer";

export interface FarmerPayload {
  full_name: string;
  mobile_number: string;
  alternate_mobile_number?: string | null;
  village: string;
  district: string;
  pickup_address: string;
  preferred_communication: "whatsapp" | "phone_call";
  preferred_language: "hi" | "en";
  status: "active" | "inactive";
  notes?: string | null;
  payment_detail?: {
    account_holder_name?: string | null;
    bank_account_number?: string | null;
    ifsc_code?: string | null;
    upi_id?: string | null;
    preferred_payment_method?: "cash" | "upi" | "bank_transfer" | null;
  } | null;
}

export const farmersService = {
  getSummary: () => apiClient.get<FarmerSummary>("/farmers/summary"),

  list: (params: {
    search?: string;
    status?: string;
    district?: string;
    product_ids?: string[];
    page?: number;
    page_size?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.status) q.set("status", params.status);
    if (params.district) q.set("district", params.district);
    if (params.product_ids?.length) {
      for (const pid of params.product_ids) {
        q.append("product_ids", pid);
      }
    }
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 20));
    return apiClient.get<PaginatedResult<FarmerListItem>>(`/farmers?${q.toString()}`);
  },

  getDetail: (farmerId: string) => apiClient.get<FarmerDetail>(`/farmers/${farmerId}`),

  create: (payload: FarmerPayload) => apiClient.post<FarmerDetail>("/farmers", payload),

  update: (farmerId: string, payload: Partial<FarmerPayload>) =>
    apiClient.patch<FarmerDetail>(`/farmers/${farmerId}`, payload),

  activate: (farmerId: string) =>
    apiClient.post<FarmerDetail>(`/farmers/${farmerId}/activate`),

  deactivate: (farmerId: string) =>
    apiClient.post<FarmerDetail>(`/farmers/${farmerId}/deactivate`),

  addAvailability: (
    farmerId: string,
    payload: {
      product_id?: string | null;
      product_name: string;
      available_quantity: string;
      unit: FarmerUnit;
      expected_purchase_price: string;
      availability_date: string;
      notes?: string | null;
    },
  ) =>
    apiClient.post<ProduceAvailabilityItem>(
      `/farmers/${farmerId}/availability`,
      payload,
    ),

  updateAvailability: (
    farmerId: string,
    availabilityId: string,
    payload: Partial<{
      product_id?: string | null;
      product_name: string;
      available_quantity: string;
      unit: FarmerUnit;
      expected_purchase_price: string;
      availability_date: string;
      notes?: string | null;
    }>,
  ) =>
    apiClient.patch<ProduceAvailabilityItem>(
      `/farmers/${farmerId}/availability/${availabilityId}`,
      payload,
    ),

  deleteAvailability: (farmerId: string, availabilityId: string) =>
    apiClient.delete<void>(`/farmers/${farmerId}/availability/${availabilityId}`),

  listSuppliedProducts: (farmerId: string) =>
    apiClient.get<FarmerSuppliedProduct[]>(`/farmers/${farmerId}/products`),

  syncSuppliedProducts: (farmerId: string, productIds: string[]) =>
    apiClient.put<FarmerSuppliedProduct[]>(`/farmers/${farmerId}/products`, {
      product_ids: productIds,
    }),

  attachSuppliedProduct: (farmerId: string, productId: string) =>
    apiClient.post<FarmerSuppliedProduct>(`/farmers/${farmerId}/products`, {
      product_id: productId,
    }),

  detachSuppliedProduct: (farmerId: string, productId: string) =>
    apiClient.delete<void>(`/farmers/${farmerId}/products/${productId}`),
};

export const searchService = {
  globalSearch: (query: string) =>
    apiClient.get<GlobalSearchHit[]>(`/search?q=${encodeURIComponent(query)}`),
};
