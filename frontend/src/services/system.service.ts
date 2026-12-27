import { apiClient } from "@/services/api-client";
import type {
  CompanySettings,
  DashboardSummary,
  NotificationListResponse,
} from "@/types/system";

export const systemService = {
  getDashboardSummary: () => apiClient.get<DashboardSummary>("/dashboard/summary"),

  listNotifications: () =>
    apiClient.get<NotificationListResponse>("/notifications"),

  markNotificationRead: (notificationId: string) =>
    apiClient.post<{ message: string }>(`/notifications/${notificationId}/read`),

  markAllNotificationsRead: () =>
    apiClient.post<{ marked_read: number }>("/notifications/read-all"),

  getCompanySettings: () =>
    apiClient.get<CompanySettings>("/settings/company"),

  updateCompanySettings: (payload: {
    company_name: string;
    logo_url?: string | null;
    contact_number?: string | null;
    email?: string | null;
    business_address?: string | null;
    currency: "INR";
    timezone: "Asia/Kolkata";
    order_cutoff_time?: string;
    minimum_order_value?: string;
    default_packing_mode?: "farm" | "central_store";
  }) => apiClient.put<CompanySettings>("/settings/company", payload),
};
