import { apiClient } from "@/services/api-client";
import type {
  PackingLocationType,
  PackingSummary,
  PackingTask,
  PackingTaskStatus,
} from "@/types/packing";

export const packingService = {
  getSummary: () => apiClient.get<PackingSummary>("/packing/summary"),

  listTasks: (params?: {
    status?: string;
    packing_location_type?: string;
    farmer_id?: string;
    order_id?: string;
    purchase_order_id?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.packing_location_type) {
      qs.set("packing_location_type", params.packing_location_type);
    }
    if (params?.farmer_id) qs.set("farmer_id", params.farmer_id);
    if (params?.order_id) qs.set("order_id", params.order_id);
    if (params?.purchase_order_id) qs.set("purchase_order_id", params.purchase_order_id);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiClient.get<PackingTask[]>(`/packing/tasks${suffix}`);
  },

  getTask: (id: string) => apiClient.get<PackingTask>(`/packing/tasks/${id}`),

  createTask: (payload: {
    packing_location_type?: PackingLocationType;
    farmer_id?: string | null;
    order_id?: string | null;
    purchase_order_id?: string | null;
    scheduled_date?: string | null;
    packing_notes?: string | null;
    items: {
      product_id: string;
      packaging_material_id?: string | null;
      target_quantity: string;
      unit?: string | null;
      pack_count: number;
      weight_per_pack?: string | null;
      pack_label?: string | null;
      expected_material_qty?: string | null;
      instructions?: string | null;
    }[];
  }) => apiClient.post<PackingTask>("/packing/tasks", payload),

  issueMaterials: (id: string) =>
    apiClient.post<PackingTask>(`/packing/tasks/${id}/issue-materials`),

  transitionTask: (
    id: string,
    payload: {
      to_status: PackingTaskStatus;
      reason?: string | null;
      item_confirmations?: {
        item_id: string;
        packed_qty_confirmed?: string | null;
        material_used_qty?: string | null;
      }[];
    },
  ) => apiClient.post<PackingTask>(`/packing/tasks/${id}/transition`, payload),

  getWhatsAppText: (id: string, lang: "hi" | "en" = "hi") =>
    apiClient.get<{ task_code: string; lang: string; message: string }>(
      `/packing/tasks/${id}/whatsapp-text?lang=${lang}`,
    ),

  listFarmerPortalTasks: () =>
    apiClient.get<PackingTask[]>("/farmer-portal/packing-tasks"),

  markFarmerPortalTaskPacked: (id: string) =>
    apiClient.post<PackingTask>(`/farmer-portal/packing-tasks/${id}/mark-packed`),

  listFarmerPortalPackagingBalances: () =>
    apiClient.get<
      {
        material_id: string;
        material_code: string;
        material_name: string;
        material_type: string;
        unit: string;
        quantity_held: string;
      }[]
    >("/farmer-portal/packaging-balances"),
};
