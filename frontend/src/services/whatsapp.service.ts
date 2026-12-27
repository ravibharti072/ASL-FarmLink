import { apiClient } from "@/services/api-client";
import type { ProduceAvailabilityItem } from "@/types/farmer";
import type { PaginatedPricingResponse } from "@/types/pricing";
import type { PurchaseOrderDetail, PurchaseOrderSummary } from "@/types/procurement";
import type {
  AutomationTriggerItem,
  FarmerPortalProfile,
  WhatsAppConversationDetail,
  WhatsAppConversationSummary,
  WhatsAppMessageItem,
} from "@/types/whatsapp";

export const farmerPortalService = {
  getProfile: () => apiClient.get<FarmerPortalProfile>("/farmer-portal/profile"),

  listPurchaseOrders: () =>
    apiClient.get<PurchaseOrderSummary[]>("/farmer-portal/purchase-orders"),

  getPurchaseOrder: (poId: string) =>
    apiClient.get<PurchaseOrderDetail>(`/farmer-portal/purchase-orders/${poId}`),

  respondToPurchaseOrder: (
    poId: string,
    payload: {
      response: "accepted" | "partially_accepted" | "rejected";
      item_confirmations?: { item_id: string; confirmed_quantity: string }[];
      notes?: string | null;
    }
  ) => apiClient.post<PurchaseOrderDetail>(`/farmer-portal/purchase-orders/${poId}/respond`, payload),

  listAvailability: () => apiClient.get<ProduceAvailabilityItem[]>("/farmer-portal/availability"),

  addAvailability: (payload: {
    product_id?: string | null;
    product_name: string;
    available_quantity: string;
    unit: string;
    expected_purchase_price: string;
    availability_date: string;
    notes?: string | null;
  }) => apiClient.post<ProduceAvailabilityItem>("/farmer-portal/availability", payload),

  updateAvailability: (
    id: string,
    payload: {
      available_quantity?: string;
      expected_purchase_price?: string;
      availability_date?: string;
      notes?: string | null;
    }
  ) => apiClient.patch<ProduceAvailabilityItem>(`/farmer-portal/availability/${id}`, payload),
};

export const whatsappService = {
  listConversations: (params: { contact_type?: string; search?: string; page?: number }) => {
    const qs = new URLSearchParams();
    if (params.contact_type) qs.set("contact_type", params.contact_type);
    if (params.search) qs.set("search", params.search);
    qs.set("page", String(params.page ?? 1));
    qs.set("page_size", "50");
    return apiClient.get<PaginatedPricingResponse<WhatsAppConversationSummary>>(
      `/whatsapp/conversations?${qs.toString()}`
    );
  },

  getConversation: (id: string) =>
    apiClient.get<WhatsAppConversationDetail>(`/whatsapp/conversations/${id}`),

  sendMessage: (
    conversationId: string,
    payload: {
      body: string;
      message_type?: "text" | "template";
      template_name?: string | null;
      language_code?: string;
      related_po_id?: string | null;
      related_order_id?: string | null;
    }
  ) =>
    apiClient.post<WhatsAppMessageItem>(
      `/whatsapp/conversations/${conversationId}/messages`,
      payload
    ),

  updateConsent: (conversationId: string, optedIn: boolean) =>
    apiClient.patch<WhatsAppConversationSummary>(
      `/whatsapp/conversations/${conversationId}/consent`,
      { opted_in: optedIn }
    ),

  retryMessage: (messageId: string) =>
    apiClient.post<WhatsAppMessageItem>(`/whatsapp/messages/${messageId}/retry`),

  listTriggers: () => apiClient.get<AutomationTriggerItem[]>("/whatsapp/triggers"),

  updateTrigger: (
    triggerKey: string,
    payload: { is_enabled: boolean; template_name?: string }
  ) => apiClient.put<AutomationTriggerItem>(`/whatsapp/triggers/${triggerKey}`, payload),

  sendPoReminders: () =>
    apiClient.post<{ sent_count: number; failed_count: number }>("/whatsapp/reminders/po"),
};
