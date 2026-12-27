import { apiClient } from "@/services/api-client";
import type {
  Employee,
  EmployeeStatus,
  EmployeeSummary,
  EmployeeType,
  UnlinkedUserOption,
} from "@/types/employee";

export const employeesService = {
  getSummary: () => apiClient.get<EmployeeSummary>("/employees/summary"),

  listUnlinkedUsers: () =>
    apiClient.get<UnlinkedUserOption[]>("/employees/unlinked-users"),

  list: (params?: {
    employee_type?: EmployeeType;
    status?: EmployeeStatus;
    unlinked_only?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.employee_type) qs.set("employee_type", params.employee_type);
    if (params?.status) qs.set("status", params.status);
    if (params?.unlinked_only) qs.set("unlinked_only", "true");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiClient.get<Employee[]>(`/employees${suffix}`);
  },

  create: (payload: {
    full_name: string;
    mobile_number: string;
    email?: string | null;
    employee_type: EmployeeType;
    designation?: string | null;
    department?: string | null;
    joining_date?: string | null;
    notes?: string | null;
  }) => apiClient.post<Employee>("/employees", payload),

  update: (
    id: string,
    payload: Partial<{
      full_name: string;
      mobile_number: string;
      email: string | null;
      employee_type: EmployeeType;
      designation: string | null;
      department: string | null;
      joining_date: string | null;
      status: EmployeeStatus;
      notes: string | null;
    }>,
  ) => apiClient.patch<Employee>(`/employees/${id}`, payload),

  linkExistingUser: (employeeId: string, userId: string) =>
    apiClient.post<Employee>(`/employees/${employeeId}/link-user`, {
      user_id: userId,
    }),

  remove: (id: string) =>
    apiClient.delete<{ message: string }>(`/employees/${id}`),
};
