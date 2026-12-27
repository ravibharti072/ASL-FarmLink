import { apiClient } from "@/services/api-client";
import type {
  AuthenticatedUser,
  AuthLoginResponse,
  SessionItem,
} from "@/types/auth";

export const authService = {
  login: (payload: { identifier: string; password: string }) =>
    apiClient.post<AuthLoginResponse>("/auth/login", payload),

  requestOtp: (payload: { identifier: string; purpose?: string }) =>
    apiClient.post<{ message: string; expires_in_seconds: number }>(
      "/auth/otp/request",
      payload,
    ),

  verifyOtp: (payload: { identifier: string; otp_code: string }) =>
    apiClient.post<AuthLoginResponse>("/auth/otp/verify", payload),

  me: () => apiClient.get<AuthenticatedUser>("/auth/me"),

  refresh: () => apiClient.post<AuthLoginResponse>("/auth/refresh"),

  logout: () => apiClient.post<{ message: string }>("/auth/logout"),

  logoutAll: () =>
    apiClient.post<{ message: string; revoked_count: number }>("/auth/logout-all"),

  listSessions: () => apiClient.get<SessionItem[]>("/auth/sessions"),

  revokeSession: (sessionId: string) =>
    apiClient.delete<{ message: string }>(`/auth/sessions/${sessionId}`),

  forgotPassword: (identifier: string) =>
    apiClient.post<{ message: string }>("/auth/forgot-password", { identifier }),

  resetPassword: (payload: { token: string; new_password: string }) =>
    apiClient.post<{ message: string }>("/auth/reset-password", payload),

  changePassword: (payload: { current_password: string; new_password: string }) =>
    apiClient.post<{ message: string }>("/auth/change-password", payload),

  setupMfa: () =>
    apiClient.post<{ secret: string; provisioning_uri: string }>("/auth/mfa/setup"),

  activateMfa: (code: string) =>
    apiClient.post<{ recovery_codes: string[]; message: string }>(
      "/auth/mfa/activate",
      { code },
    ),

  verifyMfa: (code: string) =>
    apiClient.post<{ message: string; access_token: string }>("/auth/mfa/verify", {
      code,
    }),

  disableMfa: () => apiClient.post<{ message: string }>("/auth/mfa/disable"),

  acceptInvitation: (payload: {
    token: string;
    password: string;
    preferred_language: "en" | "hi";
  }) =>
    apiClient.post<{ message: string; user_id: string }>(
      "/auth/invitations/accept",
      payload,
    ),
};
