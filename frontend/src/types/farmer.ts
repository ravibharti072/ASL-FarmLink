export type FarmerUnit = "kg" | "quintal" | "piece" | "crate";
export type FarmerCommMethod = "whatsapp" | "phone_call";
export type FarmerLanguage = "hi" | "en";
export type FarmerStatusType = "active" | "inactive";
export type FarmerPaymentMethod = "cash" | "upi" | "bank_transfer";

export interface FarmerPaymentDetail {
  account_holder_name: string | null;
  bank_account_number_masked: string | null;
  bank_account_number: string | null;
  ifsc_code: string | null;
  upi_id: string | null;
  preferred_payment_method: FarmerPaymentMethod | null;
}

export interface ProduceAvailabilityItem {
  id: string;
  farmer_id: string;
  product_id: string | null;
  product_name: string;
  available_quantity: string;
  unit: FarmerUnit;
  expected_purchase_price: string;
  availability_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface FarmerSuppliedProduct {
  id: string;
  farmer_id: string;
  product_id: string;
  product_code: string;
  product_name: string;
  hindi_name: string;
  base_unit: string;
  is_active: boolean;
  created_at: string;
}

export interface FarmerListItem {
  id: string;
  farmer_code: string;
  full_name: string;
  mobile_number: string;
  alternate_mobile_number: string | null;
  village: string;
  district: string;
  preferred_communication: FarmerCommMethod;
  preferred_language: FarmerLanguage;
  status: FarmerStatusType;
  linked_user_id: string | null;
  availability_count: number;
  supplied_product_count?: number;
  created_at: string;
}

export interface FarmerDetail {
  id: string;
  farmer_code: string;
  full_name: string;
  mobile_number: string;
  alternate_mobile_number: string | null;
  village: string;
  district: string;
  pickup_address: string;
  preferred_communication: FarmerCommMethod;
  preferred_language: FarmerLanguage;
  status: FarmerStatusType;
  notes: string | null;
  linked_user_id: string | null;
  payment_detail: FarmerPaymentDetail | null;
  produce_availabilities: ProduceAvailabilityItem[];
  supplied_products: FarmerSuppliedProduct[];
  created_at: string;
  updated_at: string;
}

export interface FarmerSummary {
  total_farmers: number;
  active_farmers: number;
  inactive_farmers: number;
  total_availability_listings: number;
}

export interface GlobalSearchHit {
  entity_type: "farmer" | "customer" | "product";
  id: string;
  title: string;
  subtitle: string;
  href: string;
}
