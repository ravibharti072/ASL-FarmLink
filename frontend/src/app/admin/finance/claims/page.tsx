"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  FileMinus,
  IndianRupee,
  Plus,
  Receipt,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { KpiCard } from "@/components/shared/kpi-card";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { apiClient } from "@/services/api-client";
import {
  claimsService,
  type ClaimItem,
  type ClaimStatus,
  type ClaimType,
} from "@/services/claims.service";

interface SimpleOption {
  id: string;
  name?: string;
  business_name?: string;
  full_name?: string;
  label?: string;
}

interface InvoiceOption {
  id: string;
  invoice_number: string;
  customer_name?: string;
  total_amount: string;
  status: string;
}

const CLAIM_TYPE_LABELS: Record<ClaimType, string> = {
  short_supply: "Short Supply",
  damaged: "Damaged",
  spoiled: "Spoiled",
  wrong_item: "Wrong Item",
  crate_dispute: "Crate Dispute",
  other: "Other",
};

function claimBadge(status: ClaimStatus): "success" | "warning" | "destructive" | "neutral" {
  if (status === "approved" || status === "resolved") return "success";
  if (status === "rejected") return "destructive";
  if (status === "under_review") return "warning";
  return "neutral";
}

export default function ClaimsAndCreditNotesPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const canManage = hasPermission("finance.manage");

  const [tab, setTab] = React.useState<"claims" | "credit-notes">("claims");
  const [newClaimOpen, setNewClaimOpen] = React.useState(false);
  const [newCnOpen, setNewCnOpen] = React.useState(false);
  const [resolveTarget, setResolveTarget] = React.useState<ClaimItem | null>(null);

  // New Claim form state
  const [claimCustomerId, setClaimCustomerId] = React.useState("");
  const [claimFarmerId, setClaimFarmerId] = React.useState("none");
  const [claimInvoiceId, setClaimInvoiceId] = React.useState("none");
  const [claimType, setClaimType] = React.useState<ClaimType>("damaged");
  const [claimAmount, setClaimAmount] = React.useState("");
  const [claimDesc, setClaimDesc] = React.useState("");

  // Resolve form state
  const [resolveStatus, setResolveStatus] = React.useState<ClaimStatus>("approved");
  const [approvedAmount, setApprovedAmount] = React.useState("");
  const [resolutionNotes, setResolutionNotes] = React.useState("");
  const [deductFarmer, setDeductFarmer] = React.useState(false);

  // Credit Note form state
  const [cnInvoiceId, setCnInvoiceId] = React.useState("");
  const [cnTaxable, setCnTaxable] = React.useState("");
  const [cnRate, setCnRate] = React.useState("0");
  const [cnReason, setCnReason] = React.useState("");

  const summaryQ = useQuery({ queryKey: ["claims-summary"], queryFn: claimsService.getSummary });
  const claimsQ = useQuery({ queryKey: ["claims-list"], queryFn: () => claimsService.listClaims() });
  const cnsQ = useQuery({ queryKey: ["credit-notes-list"], queryFn: claimsService.listCreditNotes });
  const customersQ = useQuery({
    queryKey: ["finance-options-customers"],
    queryFn: () => apiClient.get<SimpleOption[]>("/finance/options/customers"),
    enabled: newClaimOpen,
  });
  const farmersQ = useQuery({
    queryKey: ["finance-options-farmers"],
    queryFn: () => apiClient.get<SimpleOption[]>("/finance/options/farmers"),
    enabled: newClaimOpen,
  });
  const invoicesQ = useQuery({
    queryKey: ["finance-invoices"],
    queryFn: () => apiClient.get<InvoiceOption[]>("/finance/invoices"),
    enabled: newClaimOpen || newCnOpen,
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["claims-summary"] });
    void qc.invalidateQueries({ queryKey: ["claims-list"] });
    void qc.invalidateQueries({ queryKey: ["credit-notes-list"] });
  };

  const createClaimMut = useMutation({
    mutationFn: () =>
      claimsService.createClaim({
        customer_id: claimCustomerId,
        farmer_id: claimFarmerId === "none" ? undefined : claimFarmerId,
        invoice_id: claimInvoiceId === "none" ? undefined : claimInvoiceId,
        claim_type: claimType,
        claimed_amount: claimAmount || "0.00",
        description: claimDesc,
      }),
    onSuccess: () => {
      setNewClaimOpen(false);
      setClaimCustomerId("");
      setClaimFarmerId("none");
      setClaimInvoiceId("none");
      setClaimAmount("");
      setClaimDesc("");
      refresh();
      notify({ title: "Claim recorded", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Failed to record claim", description: err.message, variant: "destructive" }),
  });

  const resolveMut = useMutation({
    mutationFn: () =>
      claimsService.resolveClaim(resolveTarget!.id, {
        status: resolveStatus,
        approved_amount: approvedAmount || "0.00",
        resolution_notes: resolutionNotes || undefined,
        deduct_from_farmer_ledger: deductFarmer,
      }),
    onSuccess: () => {
      setResolveTarget(null);
      setDeductFarmer(false);
      setResolutionNotes("");
      refresh();
      notify({ title: "Claim updated", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Failed to update claim", description: err.message, variant: "destructive" }),
  });

  const issueCnMut = useMutation({
    mutationFn: () =>
      claimsService.issueCreditNote({
        invoice_id: cnInvoiceId,
        taxable_amount: cnTaxable,
        tax_rate_percent: cnRate || "0",
        reason: cnReason,
      }),
    onSuccess: () => {
      setNewCnOpen(false);
      setCnInvoiceId("");
      setCnTaxable("");
      setCnRate("0");
      setCnReason("");
      refresh();
      notify({ title: "GST credit note issued", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Failed to issue credit note", description: err.message, variant: "destructive" }),
  });

  const summary = summaryQ.data;
  const activeInvoices = (invoicesQ.data ?? []).filter((i) => i.status !== "cancelled");

  return (
    <RouteGuard
      requiredPermissions={["finance.read"]}
      allowedCategories={["platform_admin", "internal_staff"]}
    >
      <AppShell>
        <div className="space-y-5">
          <div className="flex min-h-[38px] flex-wrap items-center justify-between gap-3">
            <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
              Claims &amp; Credit Notes
            </h1>
            {canManage ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setNewCnOpen(true)}>
                  <FileMinus className="h-4 w-4" />
                  Issue Credit Note
                </Button>
                <Button onClick={() => setNewClaimOpen(true)}>
                  <Plus className="h-4 w-4" />
                  New Claim
                </Button>
              </div>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Open Claims"
              value={summary?.open_claims ?? 0}
              icon={AlertTriangle}
              variant="hero"
            />
            <KpiCard
              label="Approved / Resolved"
              value={summary?.approved_claims ?? 0}
              icon={CheckCircle2}
              theme="green"
            />
            <KpiCard
              label="Credit Notes Issued"
              value={summary?.credit_note_count ?? 0}
              icon={Receipt}
              theme="amber"
            />
            <KpiCard
              label="Total Credited"
              value={`₹${summary?.total_credited_amount ?? "0.00"}`}
              icon={IndianRupee}
              theme="teal"
            />
          </div>

          <div className="flex gap-1.5 rounded-xl border border-border bg-muted/30 p-1 w-fit">
            <button
              type="button"
              onClick={() => setTab("claims")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                tab === "claims" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
              }`}
            >
              Claims &amp; Returns
            </button>
            <button
              type="button"
              onClick={() => setTab("credit-notes")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                tab === "credit-notes"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground"
              }`}
            >
              GST Credit Notes
            </button>
          </div>

          {tab === "claims" ? (
            <Card className="overflow-hidden rounded-2xl shadow-sm">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-5 py-3">Claim ID</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3 text-right">Claimed</th>
                        <th className="px-4 py-3 text-right">Approved</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {(claimsQ.data ?? []).map((claim) => (
                        <tr key={claim.id} className="hover:bg-muted/30">
                          <td className="px-5 py-3 font-medium tabular-nums">
                            {claim.claim_number}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium">{claim.customer_name}</div>
                            <div className="line-clamp-1 text-xs text-muted-foreground">
                              {claim.description}
                            </div>
                          </td>
                          <td className="px-4 py-3">{CLAIM_TYPE_LABELS[claim.claim_type]}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            ₹{claim.claimed_amount}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            ₹{claim.approved_amount}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge variant={claimBadge(claim.status)}>
                              {claim.status.replaceAll("_", " ")}
                            </StatusBadge>
                          </td>
                          <td className="px-5 py-3 text-right">
                            {canManage ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setResolveTarget(claim);
                                  setResolveStatus(
                                    claim.status === "open" ? "approved" : claim.status,
                                  );
                                  setApprovedAmount(claim.approved_amount || claim.claimed_amount);
                                  setResolutionNotes(claim.resolution_notes ?? "");
                                  setDeductFarmer(false);
                                }}
                              >
                                Review
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                      {(claimsQ.data ?? []).length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-5 py-10 text-center text-xs text-muted-foreground"
                          >
                            No quality claims recorded yet.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="overflow-hidden rounded-2xl shadow-sm">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-5 py-3">Credit Note</th>
                        <th className="px-4 py-3">Invoice</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3 text-right">Taxable</th>
                        <th className="px-4 py-3 text-right">GST</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-5 py-3">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {(cnsQ.data ?? []).map((cn) => (
                        <tr key={cn.id} className="hover:bg-muted/30">
                          <td className="px-5 py-3 font-medium tabular-nums">
                            {cn.credit_note_number}
                          </td>
                          <td className="px-4 py-3 tabular-nums">{cn.invoice_number}</td>
                          <td className="px-4 py-3">
                            <div className="font-medium">{cn.customer_name}</div>
                            <div className="line-clamp-1 text-xs text-muted-foreground">
                              {cn.reason}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">₹{cn.taxable_amount}</td>
                          <td className="px-4 py-3 text-right tabular-nums">₹{cn.total_tax}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            ₹{cn.total_amount}
                          </td>
                          <td className="px-5 py-3 tabular-nums">{cn.credit_note_date}</td>
                        </tr>
                      ))}
                      {(cnsQ.data ?? []).length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-5 py-10 text-center text-xs text-muted-foreground"
                          >
                            No GST credit notes issued yet.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* New Claim Modal */}
        <Dialog open={newClaimOpen} onOpenChange={setNewClaimOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Record Return / Quality Claim</DialogTitle>
              <DialogDescription>
                Log short-supply, damage, spoilage, or crate dispute against a customer account.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <Select value={claimCustomerId} onValueChange={setClaimCustomerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select customer *" />
                </SelectTrigger>
                <SelectContent>
                  {(customersQ.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label ?? c.business_name ?? c.name ?? c.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={claimType} onValueChange={(v) => setClaimType(v as ClaimType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CLAIM_TYPE_LABELS).map(([k, lbl]) => (
                    <SelectItem key={k} value={k}>
                      {lbl}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                step="0.01"
                placeholder="Claimed amount (INR)"
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
              />
              <Select value={claimFarmerId} onValueChange={setClaimFarmerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Optional farmer" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No linked farmer</SelectItem>
                  {(farmersQ.data ?? []).map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.label ?? f.full_name ?? f.name ?? f.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={claimInvoiceId} onValueChange={setClaimInvoiceId}>
                <SelectTrigger>
                  <SelectValue placeholder="Optional invoice" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No linked invoice</SelectItem>
                  {activeInvoices.map((inv) => (
                    <SelectItem key={inv.id} value={inv.id}>
                      {inv.invoice_number} (₹{inv.total_amount})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                placeholder="Description *"
                value={claimDesc}
                onChange={(e) => setClaimDesc(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setNewClaimOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={!claimCustomerId || !claimDesc.trim() || createClaimMut.isPending}
                onClick={() => createClaimMut.mutate()}
              >
                {createClaimMut.isPending ? "Saving..." : "Save Claim"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Resolve Claim Modal */}
        <Dialog
          open={resolveTarget !== null}
          onOpenChange={(open) => !open && setResolveTarget(null)}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Review Claim {resolveTarget?.claim_number}</DialogTitle>
              <DialogDescription>{resolveTarget?.description}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <Select
                value={resolveStatus}
                onValueChange={(v) => setResolveStatus(v as ClaimStatus)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="under_review">Under Review</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="number"
                step="0.01"
                placeholder="Approved amount (INR)"
                value={approvedAmount}
                onChange={(e) => setApprovedAmount(e.target.value)}
              />
              <Input
                placeholder="Resolution notes"
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
              />
              {resolveTarget?.farmer_id ? (
                <label className="flex items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={deductFarmer}
                    onChange={(e) => setDeductFarmer(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  Record debit adjustment in farmer ledger ({resolveTarget.farmer_name})
                </label>
              ) : null}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setResolveTarget(null)}>
                Cancel
              </Button>
              <Button disabled={resolveMut.isPending} onClick={() => resolveMut.mutate()}>
                {resolveMut.isPending ? "Updating..." : "Update Claim"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Issue Credit Note Modal */}
        <Dialog open={newCnOpen} onOpenChange={setNewCnOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Issue GST Credit Note</DialogTitle>
              <DialogDescription>
                Original invoice remains immutable; GST split matches the source invoice automatically.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <Select value={cnInvoiceId} onValueChange={setCnInvoiceId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select invoice *" />
                </SelectTrigger>
                <SelectContent>
                  {activeInvoices.map((inv) => (
                    <SelectItem key={inv.id} value={inv.id}>
                      {inv.invoice_number} — ₹{inv.total_amount}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                step="0.01"
                placeholder="Taxable amount (INR) *"
                value={cnTaxable}
                onChange={(e) => setCnTaxable(e.target.value)}
              />
              <Input
                type="number"
                step="0.01"
                placeholder="GST rate % (e.g. 0, 5, 12)"
                value={cnRate}
                onChange={(e) => setCnRate(e.target.value)}
              />
              <Input
                placeholder="Reason for credit note *"
                value={cnReason}
                onChange={(e) => setCnReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setNewCnOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={!cnInvoiceId || !cnTaxable || !cnReason.trim() || issueCnMut.isPending}
                onClick={() => issueCnMut.mutate()}
              >
                {issueCnMut.isPending ? "Issuing..." : "Issue Credit Note"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </AppShell>
    </RouteGuard>
  );
}
