import { apiClient } from "@/services/api-client";
import type {
  HolderType,
  PackagingHolderBalance,
  PackagingMaterial,
  PackagingMaterialType,
  PackagingMovement,
  PackagingMovementType,
  PackagingSummary,
  PackagingUnit,
} from "@/types/packaging";

export const packagingService = {
  getSummary: () => apiClient.get<PackagingSummary>("/packaging/summary"),

  listMaterials: (activeOnly = false) =>
    apiClient.get<PackagingMaterial[]>(
      `/packaging/materials${activeOnly ? "?active_only=true" : ""}`,
    ),

  createMaterial: (payload: {
    name: string;
    hindi_name: string;
    material_type: PackagingMaterialType;
    unit: PackagingUnit;
    reorder_level: string;
    unit_cost: string;
    default_capacity_qty?: string | null;
    capacity_unit?: string | null;
    notes?: string | null;
  }) => apiClient.post<PackagingMaterial>("/packaging/materials", payload),

  updateMaterial: (
    id: string,
    payload: Partial<{
      name: string;
      hindi_name: string;
      material_type: PackagingMaterialType;
      unit: PackagingUnit;
      reorder_level: string;
      unit_cost: string;
      default_capacity_qty: string | null;
      capacity_unit: string | null;
      is_active: boolean;
      notes: string | null;
    }>,
  ) => apiClient.patch<PackagingMaterial>(`/packaging/materials/${id}`, payload),

  listBalances: (params?: { material_id?: string; holder_type?: string }) => {
    const qs = new URLSearchParams();
    if (params?.material_id) qs.set("material_id", params.material_id);
    if (params?.holder_type) qs.set("holder_type", params.holder_type);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiClient.get<PackagingHolderBalance[]>(`/packaging/balances${suffix}`);
  },

  listMovements: (params?: { material_id?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.material_id) qs.set("material_id", params.material_id);
    if (params?.limit) qs.set("limit", String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiClient.get<PackagingMovement[]>(`/packaging/movements${suffix}`);
  },

  recordMovement: (payload: {
    material_id: string;
    movement_type: PackagingMovementType;
    quantity: string;
    holder_type?: HolderType | null;
    holder_id?: string | null;
    reference_type?: string | null;
    reference_id?: string | null;
    reason?: string | null;
  }) => apiClient.post<PackagingMovement>("/packaging/movements", payload),
};
