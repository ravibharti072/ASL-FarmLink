export interface FarmerPortalProfile {
  farmer_id: string;
  farmer_code: string;
  full_name: string;
  mobile_number: string;
  village: string;
  district: string;
  pickup_address: string;
  preferred_communication: string;
  preferred_language: string;
  status: string;
}

export interface WhatsAppMessageItem {
  id: string;
  conversation_id: string;
  direction: "inbound" | "outbound";
  message_type: string;
  template_name: string | null;
  language_code: string | null;
  body: string;
  meta_message_id: string | null;
  status: string;
  error_message: string | null;
  retry_count: number;
  related_po_id: string | null;
  related_order_id: string | null;
  created_at: string;
}

export interface WhatsAppConversationSummary {
  id: string;
  phone_number: string;
  contact_type: "farmer" | "customer" | "unknown";
  farmer_id: string | null;
  customer_id: string | null;
  display_name: string | null;
  opted_in: boolean;
  last_inbound_at: string | null;
  last_message_at: string | null;
  unread_count: number;
  last_message_preview: string | null;
  has_failed_messages: boolean;
}

export interface WhatsAppConversationDetail {
  conversation: WhatsAppConversationSummary;
  messages: WhatsAppMessageItem[];
}

export interface AutomationTriggerItem {
  trigger_key: string;
  name: string;
  description: string;
  is_enabled: boolean;
  template_name: string;
  updated_at: string | null;
}
