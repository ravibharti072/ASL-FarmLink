export type OrderSource = "web_portal" | "whatsapp" | "phone_call" | "manual";
export type OrderStatus =
  | "pending"
  | "confirmed"
  | "processing"
  | "packed"
  | "dispatched"
  | "delivered"
  | "cancelled";
export type PaymentStatus = "unpaid" | "partially_paid" | "paid";
export type OrderPaymentMethod = "cash" | "upi" | "bank_transfer";

export interface OrderItem {
  id: string;
  product_id: string;
  product_code: string;
  product_name: string;
  hindi_name: string;
  unit: string;
  quantity: string;
  unit_selling_price: string;
  line_total: string;
}

export interface OrderStatusHistoryItem {
  id: string;
  from_status: string | null;
  to_status: string;
  reason: string | null;
  changed_by: string | null;
  created_at: string;
}

export interface OrderSummaryItem {
  id: string;
  order_number: string;
  customer_id: string;
  customer_code: string;
  customer_name: string;
  source: OrderSource;
  status: OrderStatus;
  payment_status: PaymentStatus;
  subtotal_amount: string;
  discount_amount: string;
  delivery_charges: string;
  total_amount: string;
  requested_delivery_date: string;
  requested_delivery_time: string | null;
  item_count: number;
  created_at: string;
}

export interface OrderDetail {
  id: string;
  order_number: string;
  customer_id: string;
  customer_code: string;
  customer_name: string;
  customer_mobile: string;
  source: OrderSource;
  status: OrderStatus;
  payment_status: PaymentStatus;
  subtotal_amount: string;
  discount_amount: string;
  delivery_charges: string;
  total_amount: string;
  requested_delivery_date: string;
  requested_delivery_time: string | null;
  delivery_address: string;
  payment_method: OrderPaymentMethod;
  customer_notes: string | null;
  cancellation_reason: string | null;
  cutoff_overridden: boolean;
  cutoff_override_reason: string | null;
  items: OrderItem[];
  status_history: OrderStatusHistoryItem[];
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductDemandSummaryItem {
  product_id: string;
  product_code: string;
  product_name: string;
  hindi_name: string;
  unit: string;
  total_quantity: string;
  order_count: number;
  total_sales_amount: string;
}

export interface DailyOrderSummary {
  target_date: string;
  total_orders: number;
  pending_orders: number;
  confirmed_orders: number;
  total_sales_amount: string;
  product_totals: ProductDemandSummaryItem[];
}

export interface CustomerPortalProfile {
  customer_id: string;
  customer_code: string;
  business_name: string;
  contact_person_name: string;
  mobile_number: string;
  email: string | null;
  customer_type: string;
  delivery_address: string;
  preferred_delivery_time: string | null;
  delivery_instructions: string | null;
  preferred_payment_method: OrderPaymentMethod;
  payment_terms: string;
  credit_limit: string | null;
  status: string;
}
