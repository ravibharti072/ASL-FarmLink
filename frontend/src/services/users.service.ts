import { apiClient } from "@/services/api-client";
import type {
  CreateUserPayload,
  InvitationItem,
  PaginatedResult,
  ScopeItem,
  UserDetail,
  UserLimits,
  UserListItem,
} from "@/types/auth";

export const usersService = {
  list: (params: {
    search?: string;
    category?: string;
    status?: string;
    role_id?: string;
    page?: number;
    page_size?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.category) q.set("category", params.category);
    if (params.status) q.set("status", params.status);
    if (params.role_id) q.set("role_id", params.role_id);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 20));
    return apiClient.get<PaginatedResult<UserListItem>>(`/users?${q.toString()}`);
  },

  getDetail: (userId: string) => apiClient.get<UserDetail>(`/users/${userId}`),

  getLimits: () => apiClient.get<UserLimits>("/users/limits"),

  create: (payload: CreateUserPayload) =>
    apiClient.post<UserListItem>("/users", payload),

  update: (
    userId: string,
    payload: {
      full_name?: string;
      preferred_language?: "en" | "hi";
      organization_name?: string;
      branch_name?: string;
      department?: string;
      designation?: string;
    },
  ) => apiClient.patch<{ message: string }>(`/users/${userId}`, payload),

  activate: (userId: string) =>
    apiClient.post<{ message: string }>(`/users/${userId}/activate`),

  suspend: (userId: string, reason: string) =>
    apiClient.post<{ message: string }>(`/users/${userId}/suspend`, { reason }),

  deactivate: (userId: string, reason: string) =>
    apiClient.post<{ message: string }>(`/users/${userId}/deactivate`, { reason }),

  assignRoles: (userId: string, roleIds: string[]) =>
    apiClient.put(`/users/${userId}/roles`, { role_ids: roleIds }),

  updateScopes: (userId: string, scopes: ScopeItem[]) =>
    apiClient.put<ScopeItem[]>(`/users/${userId}/scopes`, { scopes }),

  revokeSessions: (userId: string) =>
    apiClient.post<{ message: string; revoked_count: number }>(
      `/users/${userId}/sessions/revoke`,
    ),

  listInvitations: (params: { status?: string; page?: number; page_size?: number }) => {
    const q = new URLSearchParams();
    if (params.status) q.set("status", params.status);
    q.set("page", String(params.page ?? 1));
    q.set("page_size", String(params.page_size ?? 20));
    return apiClient.get<PaginatedResult<InvitationItem>>(
      `/users/invitations?${q.toString()}`,
    );
  },

  createInvitation: (payload: {
    full_name: string;
    email?: string;
    mobile_number?: string;
    account_category: string;
    role_ids: string[];
    scopes?: ScopeItem[];
  }) => apiClient.post<InvitationItem>("/users/invitations", payload),

  revokeInvitation: (invitationId: string) =>
    apiClient.post<InvitationItem>(`/users/invitations/${invitationId}/revoke`),
};
