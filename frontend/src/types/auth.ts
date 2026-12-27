export interface ScopeItem {
  scope_type: string;
  scope_id: string;
}

export interface AuthenticatedUser {
  id: string;
  full_name: string;
  email: string | null;
  mobile_number: string | null;
  account_category:
    | "platform_admin"
    | "internal_staff"
    | "customer"
    | "farmer"
    | "driver";
  status: string;
  preferred_language: "en" | "hi";
  email_verified: boolean;
  mobile_verified: boolean;
  is_mfa_enforced: boolean;
  mfa_enabled: boolean;
  mfa_verified: boolean;
  roles: string[];
  permissions: string[];
  scopes: ScopeItem[];
}

export interface AuthLoginResponse {
  user: AuthenticatedUser;
  mfa_required: boolean;
  mfa_enrollment_required: boolean;
  access_token: string;
  csrf_token: string;
}

export interface SessionItem {
  id: string;
  device_info: string | null;
  ip_address: string | null;
  mfa_verified: boolean;
  is_current: boolean;
  created_at: string;
  last_active_at: string;
  expires_at: string;
}

export interface RoleBadge {
  id: string;
  name: string;
  slug: string;
  category: string;
}

export interface UserListItem {
  id: string;
  full_name: string;
  email: string | null;
  mobile_number: string | null;
  account_category: string;
  status: string;
  preferred_language: string;
  mfa_enabled: boolean;
  last_login_at: string | null;
  created_at: string;
  roles: RoleBadge[];
}

export interface UserDetail extends UserListItem {
  email_verified: boolean;
  mobile_verified: boolean;
  is_mfa_enforced: boolean;
  deactivated_at: string | null;
  deactivation_reason: string | null;
  organization_name: string | null;
  branch_name: string | null;
  department: string | null;
  designation: string | null;
  effective_permissions: string[];
  scopes: ScopeItem[];
  active_sessions_count: number;
  recent_login_attempts: {
    id: string;
    auth_method: string;
    success: boolean;
    failure_reason: string | null;
    ip_address: string | null;
    created_at: string;
  }[];
}

export interface PermissionItem {
  id: string;
  code: string;
  name: string;
  group_name: string;
  description: string | null;
  is_high_risk: boolean;
  is_active_module: boolean;
}

export interface RoleItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: string;
  is_system: boolean;
  is_active: boolean;
  user_count: number;
  permissions: PermissionItem[];
}

export interface InvitationItem {
  id: string;
  full_name: string;
  email: string | null;
  mobile_number: string | null;
  account_category: string;
  status: string;
  role_ids: string[];
  expires_at: string;
  created_at: string;
  accepted_at: string | null;
  invitation_token?: string | null;
}

export interface AuditLogItem {
  id: string;
  actor_id: string | null;
  target_entity_type: string;
  target_entity_id: string | null;
  action: string;
  result: string;
  request_id: string | null;
  ip_address: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface SecurityEventItem {
  id: string;
  user_id: string | null;
  event_type: string;
  severity: string;
  ip_address: string | null;
  request_id: string | null;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface UserLimits {
  max_super_admins: number;
  super_admin_count: number;
  remaining_super_admin_slots: number;
}

export interface CreateUserPayload {
  full_name: string;
  email?: string;
  mobile_number?: string;
  password: string;
  account_category:
    | "platform_admin"
    | "internal_staff"
    | "customer"
    | "farmer"
    | "driver";
  preferred_language?: "en" | "hi";
  role_ids: string[];
  department?: string;
  designation?: string;
  linked_customer_id?: string;
  linked_farmer_id?: string;
  linked_employee_id?: string;
  scopes?: ScopeItem[];
}

export interface PaginatedResult<T> {
  success: boolean;
  data: T[];
  meta: {
    page: number;
    page_size: number;
    total_items: number;
    total_pages: number;
  };
}
