export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  link_href: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  unread_count: number;
  items: NotificationItem[];
}

export interface CompanySettings {
  company_name: string;
  logo_url: string | null;
  contact_number: string | null;
  email: string | null;
  business_address: string | null;
  currency: "INR";
  timezone: "Asia/Kolkata";
  order_cutoff_time?: string;
  minimum_order_value?: string;
  default_packing_mode?: "farm" | "central_store";
  updated_at: string | null;
}

export interface DashboardSummary {
  kpis: {
    active_farmers: number | null;
    active_customers: number | null;
    today_orders: number | null;
    today_sales_inr: string | null;
    procurement_cost_inr: string | null;
    pending_deliveries: number | null;
    outstanding_customer_payments_inr: string | null;
    pending_farmer_payments_inr: string | null;
    contribution_margin_inr: string | null;
  };
  produce_availability_listings: number | null;
  today_orders_summary_available: boolean;
  pending_procurement_summary_available: boolean;
  recent_activity: {
    id: string;
    action: string;
    target_entity_type: string;
    created_at: string;
  }[];
  attention_items: {
    key: string;
    title: string;
    count: number;
    href: string;
    severity: string;
  }[];
}
