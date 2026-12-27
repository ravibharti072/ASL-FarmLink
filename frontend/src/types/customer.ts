export type CustomerType =
  | "restaurant"
  | "hotel"
  | "cafe"
  | "caterer"
  | "street_food_vendor"
  | "vegetable_seller"
  | "fruit_seller"
  | "other";

export type OrderingMethod = "whatsapp" | "phone_call" | "web_portal";
export type CustomerStatusType = "active" | "inactive";
export type CustomerPaymentMethod = "cash" | "upi" | "bank_transfer";
export type PaymentTermsType = "immediate" | "daily" | "weekly" | "credit";

export interface CustomerListItem {
  id: string;
  customer_code: string;
  business_name: string;
  contact_person_name: string;
  mobile_number: string;
  email: string | null;
  customer_type: CustomerType;
  preferred_ordering_method: OrderingMethod;
  payment_terms: PaymentTermsType;
  status: CustomerStatusType;
  linked_user_id: string | null;
  created_at: string;
}

export interface CustomerDetail {
  id: string;
  customer_code: string;
  business_name: string;
  contact_person_name: string;
  mobile_number: string;
  alternate_mobile_number: string | null;
  email: string | null;
  customer_type: CustomerType;
  delivery_address: string;
  gps_location: string | null;
  gstin: string | null;
  preferred_ordering_method: OrderingMethod;
  status: CustomerStatusType;
  notes: string | null;
  preferred_delivery_time: string | null;
  delivery_instructions: string | null;
  preferred_payment_method: CustomerPaymentMethod;
  payment_terms: PaymentTermsType;
  credit_limit: string | null;
  payment_due_days: number | null;
  linked_user_id: string | null;
  linked_user_status: string | null;
  created_at: string;
  updated_at: string;
}

export interface DuplicateCustomerMatch {
  id: string;
  customer_code: string;
  business_name: string;
  mobile_number: string;
  gstin: string | null;
  match_reason: string;
}

export interface CustomerCSVImportResult {
  created_count: number;
  skipped_count: number;
  errors: { row: number; message: string }[];
}
