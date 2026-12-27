import { apiClient } from "@/services/api-client";
import type { PaginatedResult } from "@/types/auth";
import type {
  ProductBaseUnit,
  ProductCSVImportResult,
  ProductCategory,
  ProductDetail,
  ProductListItem,
  ProductPriceItem,
  ProductStatusType,
} from "@/types/product";

export interface ProductPayload {
  name: string;
  hindi_name: string;
  category_id: string;
  base_unit: ProductBaseUnit;
  status: ProductStatusType;
  image_url?: string | null;
  alternative_names: string[];
  description?: string | null;
  crate_to_base_factor?: string | null;
  bunch_to_base_factor?: string | null;
}

export const productsService = {
  listCategories: (activeOnly = false) =>
    apiClient.get<ProductCategory[]>(`/product-categories?active_only=${activeOnly}`),

  createCategory: (payload: { name: string; description?: string | null }) =>
    apiClient.post<ProductCategory>("/product-categories", payload),

  updateCategory: (
    categoryId: string,
    payload: { name?: string; description?: string | null; is_active?: boolean },
  ) => apiClient.patch<ProductCategory>(`/product-categories/${categoryId}`, payload),

  list: (params: {
    search?: string;
    category_id?: string;
    status?: string;
    page?: number;
    page_size?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.category_id) q.set("category_id", params.category_id);
    if (params.status) q.set("status", params.status);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 20));
    return apiClient.get<PaginatedResult<ProductListItem>>(`/products?${q.toString()}`);
  },

  getDetail: (productId: string) =>
    apiClient.get<ProductDetail>(`/products/${productId}`),

  create: (payload: ProductPayload) =>
    apiClient.post<ProductDetail>("/products", payload),

  update: (productId: string, payload: Partial<ProductPayload>) =>
    apiClient.patch<ProductDetail>(`/products/${productId}`, payload),

  activate: (productId: string) =>
    apiClient.post<ProductDetail>(`/products/${productId}/activate`),

  deactivate: (productId: string) =>
    apiClient.post<ProductDetail>(`/products/${productId}/deactivate`),

  delete: (productId: string) =>
    apiClient.delete<void>(`/products/${productId}`),

  addPrice: (
    productId: string,
    payload: {
      farmer_purchase_price: string;
      customer_selling_price: string;
      reference_mandi_price?: string | null;
      effective_date: string;
    },
  ) => apiClient.post<ProductPriceItem>(`/products/${productId}/prices`, payload),

  importCsv: (csvContent: string) =>
    apiClient.post<ProductCSVImportResult>("/products/import-csv", {
      csv_content: csvContent,
    }),
};
