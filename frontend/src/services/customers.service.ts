import { apiClient } from "@/services/api-client";
import type { PaginatedResult } from "@/types/auth";
import type {
  CustomerCSVImportResult,
  CustomerDetail,
  CustomerListItem,
  CustomerPaymentMethod,
  CustomerStatusType,
  CustomerType,
  DuplicateCustomerMatch,
  OrderingMethod,
  PaymentTermsType,
} from "@/types/customer";

export interface CustomerPayload {
  business_name: string;
  contact_person_name: string;
  mobile_number: string;
  alternate_mobile_number?: string | null;
  email?: string | null;
  customer_type: CustomerType;
  delivery_address: string;
  gps_location?: string | null;
  gstin?: string | null;
  preferred_ordering_method: OrderingMethod;
  status: CustomerStatusType;
  notes?: string | null;
  preferred_delivery_time?: string | null;
  delivery_instructions?: string | null;
  preferred_payment_method: CustomerPaymentMethod;
  payment_terms: PaymentTermsType;
  credit_limit?: string | null;
  payment_due_days?: number | null;
}

export const customersService = {
  list: (params: {
    search?: string;
    customer_type?: string;
    status?: string;
    page?: number;
    page_size?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.customer_type) q.set("customer_type", params.customer_type);
    if (params.status) q.set("status", params.status);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 20));
    return apiClient.get<PaginatedResult<CustomerListItem>>(
      `/customers?${q.toString()}`,
    );
  },

  checkDuplicates: (params: {
    mobile_number?: string;
    business_name?: string;
    gstin?: string;
    exclude_id?: string;
  }) => {
    const q = new URLSearchParams();
    if (params.mobile_number) q.set("mobile_number", params.mobile_number);
    if (params.business_name) q.set("business_name", params.business_name);
    if (params.gstin) q.set("gstin", params.gstin);
    if (params.exclude_id) q.set("exclude_id", params.exclude_id);
    return apiClient.get<DuplicateCustomerMatch[]>(
      `/customers/duplicates?${q.toString()}`,
    );
  },

  getDetail: (customerId: string) =>
    apiClient.get<CustomerDetail>(`/customers/${customerId}`),

  create: (payload: CustomerPayload) =>
    apiClient.post<CustomerDetail>("/customers", payload),

  update: (customerId: string, payload: Partial<CustomerPayload>) =>
    apiClient.patch<CustomerDetail>(`/customers/${customerId}`, payload),

  activate: (customerId: string) =>
    apiClient.post<CustomerDetail>(`/customers/${customerId}/activate`),

  deactivate: (customerId: string) =>
    apiClient.post<CustomerDetail>(`/customers/${customerId}/deactivate`),

  importCsv: (csvContent: string) =>
    apiClient.post<CustomerCSVImportResult>("/customers/import-csv", {
      csv_content: csvContent,
    }),

  provisionAccount: (
    customerId: string,
    payload: { password: string; preferred_language: "en" | "hi" },
  ) => apiClient.post<CustomerDetail>(`/customers/${customerId}/account`, payload),

  activateAccount: (customerId: string) =>
    apiClient.post<{ message: string }>(`/customers/${customerId}/account/activate`),

  deactivateAccount: (customerId: string) =>
    apiClient.post<{ message: string }>(
      `/customers/${customerId}/account/deactivate`,
    ),

  resetAccountPassword: (customerId: string) =>
    apiClient.post<{ message: string; reset_token: string }>(
      `/customers/${customerId}/account/reset-password`,
    ),
};
