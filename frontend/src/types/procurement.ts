export type PurchaseOrderStatus =
  | "draft"
  | "awaiting_confirmation"
  | "confirmed"
  | "partially_confirmed"
  | "ready_for_collection"
  | "received"
  | "cancelled";

export type FarmerResponseStatus =
  | "awaiting_response"
  | "accepted"
  | "partially_accepted"
  | "rejected";

export interface DemandConsolidationRow {
  product_id: string;
  product_code: string;
  product_name: string;
  hindi_name: string;
  unit: string;
  customer_demand: string;
  adjusted_demand: string | null;
  adjustment_reason: string | null;
  effective_demand: string;
  available_inventory: string;
  confirmed_procurement_qty: string;
  pending_procurement_qty: string;
  remaining_shortage: string;
  reference_purchase_price: string | null;
  estimated_procurement_cost: string;
  confirmed_order_count: number;
}

export interface DemandConsolidation {
  target_date: string;
  total_products: number;
  total_shortage_items: number;
  total_estimated_cost: string;
  items: DemandConsolidationRow[];
}

export interface FarmerCandidate {
  availability_id: string | null;
  farmer_id: string;
  farmer_code: string;
  farmer_name: string;
  village: string;
  district: string;
  pickup_address: string;
  preferred_communication: string;
  preferred_language: string;
  available_quantity: string;
  reserved_quantity: string;
  remaining_available: string;
  unit: string;
  expected_purchase_price: string;
  availability_date: string | null;
  is_suggested: boolean;
  has_availability?: boolean;
  is_mapped_supplier?: boolean;
}

export interface PurchaseOrderItem {
  id: string;
  product_id: string;
  availability_id: string | null;
  product_code: string;
  product_name: string;
  hindi_name: string;
  unit: string;
  required_quantity: string;
  confirmed_quantity: string | null;
  agreed_purchase_price: string;
  line_total: string;
}

export interface PurchaseOrderStatusHistoryItem {
  id: string;
  from_status: string | null;
  to_status: string;
  reason: string | null;
  changed_by: string | null;
  created_at: string;
}

export interface PurchaseOrderSummary {
  id: string;
  po_number: string;
  farmer_id: string;
  farmer_code: string;
  farmer_name: string;
  farmer_mobile: string;
  demand_date: string;
  expected_collection_date: string;
  status: PurchaseOrderStatus;
  farmer_response: FarmerResponseStatus;
  total_amount: string;
  item_count: number;
  is_manual_stock: boolean;
  margin_warning: string | null;
  created_at: string;
}

export interface PurchaseOrderDetail {
  id: string;
  po_number: string;
  farmer_id: string;
  farmer_code: string;
  farmer_name: string;
  farmer_mobile: string;
  preferred_communication: string;
  preferred_language: string;
  demand_date: string;
  expected_collection_date: string;
  expected_collection_time: string | null;
  pickup_address: string;
  status: PurchaseOrderStatus;
  farmer_response: FarmerResponseStatus;
  response_notes: string | null;
  responded_at: string | null;
  total_amount: string;
  is_manual_stock: boolean;
  excess_purchase_reason: string | null;
  margin_warning: string | null;
  notes: string | null;
  cancellation_reason: string | null;
  whatsapp_message_en: string;
  whatsapp_message_hi: string;
  items: PurchaseOrderItem[];
  status_history: PurchaseOrderStatusHistoryItem[];
  created_at: string;
  updated_at: string;
}
