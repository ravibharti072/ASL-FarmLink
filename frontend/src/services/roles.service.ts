import { apiClient } from "@/services/api-client";
import type {
  AuditLogItem,
  PaginatedResult,
  PermissionItem,
  RoleItem,
  SecurityEventItem,
} from "@/types/auth";

export const rolesService = {
  listRoles: () => apiClient.get<RoleItem[]>("/roles"),

  createRole: (payload: {
    name: string;
    slug: string;
    description?: string;
    category: string;
    permission_codes: string[];
  }) => apiClient.post<RoleItem>("/roles", payload),

  updateRole: (
    roleId: string,
    payload: { name?: string; description?: string; is_active?: boolean },
  ) => apiClient.patch<{ message: string }>(`/roles/${roleId}`, payload),

  updateRolePermissions: (roleId: string, permissionCodes: string[]) =>
    apiClient.put<PermissionItem[]>(`/roles/${roleId}/permissions`, {
      permission_codes: permissionCodes,
    }),

  listPermissions: () => apiClient.get<PermissionItem[]>("/permissions"),

  listAuditLogs: (page = 1, pageSize = 20) =>
    apiClient.get<PaginatedResult<AuditLogItem>>(
      `/audit-logs?page=${page}&page_size=${pageSize}`,
    ),

  listSecurityEvents: (page = 1, pageSize = 20) =>
    apiClient.get<PaginatedResult<SecurityEventItem>>(
      `/security-events?page=${page}&page_size=${pageSize}`,
    ),
};
