import { apiClient } from "@/services/api-client";

export interface PnLReport {
  start_date: string;
  end_date: string;
  order_count: number;
  po_count: number;
  invoice_count: number;
  order_revenue: string;
  invoiced_subtotal: string;
  invoiced_tax: string;
  invoiced_total: string;
  procurement_cost: string;
  gross_margin_amount: string;
  gross_margin_percent: string;
  collections_received: string;
  farmer_payouts_paid: string;
}

export interface WastageProductSummary {
  product_id: string;
  product_code: string;
  product_name: string;
  unit: string;
  wastage_quantity: string;
  qc_reject_quantity: string;
  total_loss_quantity: string;
  event_count: number;
}

export interface WastageEventRow {
  id: string;
  created_at: string;
  product_code: string;
  product_name: string;
  movement_type: string;
  quantity: string;
  unit: string;
  reason: string | null;
}

export interface WastageReport {
  start_date: string;
  end_date: string;
  total_events: number;
  by_product: WastageProductSummary[];
  events: WastageEventRow[];
}

export interface GstRegisterRow {
  invoice_id: string;
  invoice_number: string;
  invoice_date: string;
  customer_code: string;
  customer_name: string;
  customer_gstin: string | null;
  gst_type: string;
  hsn_codes: string;
  subtotal: string;
  cgst_amount: string;
  sgst_amount: string;
  igst_amount: string;
  total_tax: string;
  total_amount: string;
  amount_paid: string;
  balance_due: string;
  status: string;
}

export interface GstHsnSummaryRow {
  hsn_code: string;
  tax_rate_percent: string;
  total_quantity: string;
  taxable_amount: string;
  tax_amount: string;
  line_total: string;
}

export interface GstRegisterReport {
  start_date: string;
  end_date: string;
  invoice_count: number;
  subtotal_total: string;
  cgst_total: string;
  sgst_total: string;
  igst_total: string;
  tax_total: string;
  invoice_total: string;
  invoices: GstRegisterRow[];
  hsn_summary: GstHsnSummaryRow[];
}

export interface CustomerReceivableRow {
  customer_id: string;
  customer_code: string;
  customer_name: string;
  credit_limit: string;
  unpaid_invoices: number;
  current_amount: string;
  days_1_30: string;
  days_31_60: string;
  days_60_plus: string;
  total_balance_due: string;
}

export interface FarmerPayableRow {
  farmer_id: string;
  farmer_code: string;
  farmer_name: string;
  total_credited: string;
  total_paid: string;
  net_payable: string;
}

export interface PayablesReceivablesReport {
  as_of_date: string;
  total_receivables: string;
  overdue_receivables: string;
  total_farmer_payables: string;
  receivables: CustomerReceivableRow[];
  payables: FarmerPayableRow[];
}

export const reportsService = {
  getPnL: (startDate: string, endDate: string) =>
    apiClient.get<PnLReport>(
      `/reports/pnl?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`,
    ),
  getWastage: (startDate: string, endDate: string) =>
    apiClient.get<WastageReport>(
      `/reports/wastage?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`,
    ),
  getGstRegister: (startDate: string, endDate: string) =>
    apiClient.get<GstRegisterReport>(
      `/reports/gst-register?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`,
    ),
  getPayablesReceivables: () =>
    apiClient.get<PayablesReceivablesReport>("/reports/payables-receivables"),
};
