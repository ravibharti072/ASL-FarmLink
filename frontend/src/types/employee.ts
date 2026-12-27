export type EmployeeType = "partner" | "staff" | "driver";
export type EmployeeStatus = "active" | "inactive" | "exited";

export interface EmployeeSummary {
  total: number;
  active: number;
  partners: number;
  staff: number;
  drivers: number;
  unlinked: number;
}

export interface Employee {
  id: string;
  employee_code: string;
  full_name: string;
  mobile_number: string;
  email: string | null;
  employee_type: EmployeeType;
  designation: string | null;
  department: string | null;
  joining_date: string | null;
  status: EmployeeStatus;
  notes: string | null;
  linked_user_id: string | null;
  linked_user_email: string | null;
  linked_user_name: string | null;
  linked_user_status: string | null;
  created_at: string;
  updated_at: string;
}

export interface UnlinkedUserOption {
  id: string;
  full_name: string;
  email: string | null;
  mobile_number: string | null;
  account_category: string;
  status: string;
}
