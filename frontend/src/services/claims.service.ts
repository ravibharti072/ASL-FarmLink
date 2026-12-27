import { apiClient } from "@/services/api-client";

export type ClaimType =
  | "short_supply"
  | "damaged"
  | "spoiled"
  | "wrong_item"
  | "crate_dispute"
  | "other";

export type ClaimStatus =
  | "open"
  | "under_review"
  | "approved"
  | "rejected"
  | "resolved";

export interface ClaimsSummary {
  open_claims: number;
  approved_claims: number;
  credit_note_count: number;
  total_credited_amount: string;
}

export interface ClaimItem {
  id: string;
  claim_number: string;
  customer_id: string;
  customer_name: string;
  order_id: string | null;
  invoice_id: string | null;
  invoice_number: string | null;
  product_id: string | null;
  product_name: string | null;
  farmer_id: string | null;
  farmer_name: string | null;
  claim_type: ClaimType;
  status: ClaimStatus;
  claimed_quantity: string | null;
  unit: string | null;
  claimed_amount: string;
  approved_amount: string;
  description: string;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface CreditNoteItem {
  id: string;
  credit_note_number: string;
  invoice_id: string;
  invoice_number: string;
  customer_id: string;
  customer_name: string;
  claim_id: string | null;
  credit_note_date: string;
  gst_type: string;
  taxable_amount: string;
  tax_rate_percent: string;
  cgst_amount: string;
  sgst_amount: string;
  igst_amount: string;
  total_tax: string;
  total_amount: string;
  reason: string;
  created_at: string;
}

export const claimsService = {
  getSummary: () => apiClient.get<ClaimsSummary>("/claims/summary"),
  listClaims: (status?: string) =>
    apiClient.get<ClaimItem[]>(status ? `/claims?status=${encodeURIComponent(status)}` : "/claims"),
  createClaim: (payload: {
    customer_id: string;
    invoice_id?: string;
    farmer_id?: string;
    claim_type: ClaimType;
    claimed_amount: string;
    description: string;
  }) => apiClient.post<ClaimItem>("/claims", payload),
  resolveClaim: (
    claimId: string,
    payload: {
      status: ClaimStatus;
      approved_amount: string;
      resolution_notes?: string;
      deduct_from_farmer_ledger?: boolean;
    },
  ) => apiClient.post<ClaimItem>(`/claims/${claimId}/resolve`, payload),
  listCreditNotes: () => apiClient.get<CreditNoteItem[]>("/claims/credit-notes"),
  issueCreditNote: (payload: {
    invoice_id: string;
    claim_id?: string;
    taxable_amount: string;
    tax_rate_percent: string;
    reason: string;
  }) => apiClient.post<CreditNoteItem>("/claims/credit-notes", payload),
};
