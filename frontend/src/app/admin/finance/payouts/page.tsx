"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  IndianRupee,
  MoreVertical,
  Plus,
  Receipt,
  ShieldCheck,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { KpiCard } from "@/components/shared/kpi-card";
import { Pagination, paginateRows } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { cn, formatBusinessDateTime, todayBusinessISO } from "@/lib/utils";
import { apiClient } from "@/services/api-client";

const CREATE_PAYOUT_FORM_ID = "create-farmer-payout-form";

function toPaise(raw: string): bigint {
  const cleaned = String(raw ?? "0").trim().replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return BigInt(0);
  const negative = cleaned.startsWith("-");
  const abs = negative ? cleaned.slice(1) : cleaned;
  const [whole = "0", frac = ""] = abs.split(".");
  const scaled = BigInt(whole) * BigInt(100) + BigInt(frac.padEnd(2, "0").slice(0, 2));
  return negative ? -scaled : scaled;
}

function formatIndianWhole(whole: bigint): string {
  const s = whole.toString();
  if (s.length <= 3) return s;
  const lastThree = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${lastThree}`;
}

function formatMoney(raw: string | undefined): string {
  const paise = toPaise(raw ?? "0");
  const negative = paise < BigInt(0);
  const abs = negative ? -paise : paise;
  return `${negative ? "-" : ""}₹${formatIndianWhole(abs / BigInt(100))}.${String(abs % BigInt(100)).padStart(2, "0")}`;
}

function formatPaymentMethod(method: string): string {
  switch (method) {
    case "upi":
      return "UPI";
    case "bank_transfer":
      return "Bank Transfer";
    case "cash":
      return "Cash";
    case "cheque":
      return "Cheque";
    default:
      return method.replaceAll("_", " ");
  }
}

function statusVariant(status: string): "success" | "warning" | "destructive" | "neutral" {
  switch (status) {
    case "paid":
      return "success";
    case "approved":
      return "warning";
    case "cancelled":
      return "destructive";
    case "draft":
    default:
      return "neutral";
  }
}

interface FinanceSummary {
  total_farmer_payouts_paid: string;
  pending_farmer_payouts_amount: string;
}

interface FarmerOption {
  id: string;
  full_name: string;
  farmer_code: string;
}

interface FarmerPayout {
  id: string;
  payout_number: string;
  farmer_id: string;
  farmer_name: string;
  farmer_code: string;
  payout_date: string;
  amount: string;
  payment_method: string;
  status: string;
  reference_number: string | null;
}

interface LedgerEntry {
  id: string;
  entry_type: string;
  amount: string;
  description: string;
  created_at: string;
}

interface FarmerLedger {
  farmer_name: string;
  total_credits: string;
  total_debits: string;
  net_balance_payable: string;
  entries: LedgerEntry[];
}

function PayoutsContent() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("finance.manage");
  const canApprove = hasPermission("payments.approve");

  const [createOpen, setCreateOpen] = React.useState(false);
  const [farmerId, setFarmerId] = React.useState("");
  const [payoutDate, setPayoutDate] = React.useState(todayBusinessISO);
  const [amount, setAmount] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState("bank_transfer");
  const [reference, setReference] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [methodFilter, setMethodFilter] = React.useState("all");
  const [payoutPage, setPayoutPage] = React.useState(1);
  const [payoutPageSize, setPayoutPageSize] = React.useState(10);

  const [ledgerFarmerId, setLedgerFarmerId] = React.useState("");
  const [ledgerPage, setLedgerPage] = React.useState(1);
  const [ledgerPageSize, setLedgerPageSize] = React.useState(10);

  React.useEffect(() => {
    setLedgerPage(1);
  }, [ledgerFarmerId]);

  React.useEffect(() => {
    setPayoutPage(1);
  }, [search, statusFilter, methodFilter]);

  const summaryQ = useQuery({
    queryKey: ["finance", "summary"],
    queryFn: () => apiClient.get<FinanceSummary>("/finance/summary"),
  });

  const payoutsQ = useQuery({
    queryKey: ["finance", "payouts"],
    queryFn: () => apiClient.get<FarmerPayout[]>("/finance/payouts"),
  });

  const farmersQ = useQuery({
    queryKey: ["finance", "options", "farmers"],
    queryFn: () => apiClient.get<FarmerOption[]>("/finance/options/farmers"),
  });

  const ledgerQ = useQuery({
    queryKey: ["finance", "ledger", ledgerFarmerId],
    queryFn: () => apiClient.get<FarmerLedger>(`/finance/farmers/${ledgerFarmerId}/ledger`),
    enabled: Boolean(ledgerFarmerId),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiClient.post("/finance/payouts", {
        farmer_id: farmerId,
        payout_date: payoutDate,
        amount,
        payment_method: paymentMethod,
        reference_number: reference || undefined,
      }),
    onSuccess: () => {
      setError(null);
      setAmount("");
      setReference("");
      setCreateOpen(false);
      void qc.invalidateQueries({ queryKey: ["finance"] });
      notify({
        variant: "success",
        title: "Payout created",
        description: "The draft payout has been recorded for approval.",
      });
    },
    onError: (err: Error) => setError(err.message),
  });

  const approveMut = useMutation({
    mutationFn: (id: string) => apiClient.post(`/finance/payouts/${id}/approve`, {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance"] });
      notify({ variant: "success", title: "Payout approved" });
    },
    onError: (err: Error) =>
      notify({ variant: "destructive", title: "Approval failed", description: err.message }),
  });

  const markPaidMut = useMutation({
    mutationFn: (id: string) => apiClient.post(`/finance/payouts/${id}/mark-paid`, {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance"] });
      notify({
        variant: "success",
        title: "Payout settled",
        description: "Marked as paid and recorded in the farmer ledger.",
      });
    },
    onError: (err: Error) =>
      notify({ variant: "destructive", title: "Settlement failed", description: err.message }),
  });

  const payouts = React.useMemo(() => payoutsQ.data ?? [], [payoutsQ.data]);

  const statusCounts = React.useMemo(() => {
    let draft = 0;
    let approved = 0;
    let paid = 0;
    for (const p of payouts) {
      if (p.status === "draft") draft += 1;
      else if (p.status === "approved") approved += 1;
      else if (p.status === "paid") paid += 1;
    }
    return { total: payouts.length, draft, approved, paid };
  }, [payouts]);

  const normalizedSearch = search.trim().toLowerCase();
  const filteredPayouts = React.useMemo(
    () =>
      payouts.filter((p) => {
        if (statusFilter !== "all" && p.status !== statusFilter) return false;
        if (methodFilter !== "all" && p.payment_method !== methodFilter) return false;
        if (!normalizedSearch) return true;
        return (
          p.payout_number.toLowerCase().includes(normalizedSearch) ||
          p.farmer_name.toLowerCase().includes(normalizedSearch) ||
          p.farmer_code.toLowerCase().includes(normalizedSearch)
        );
      }),
    [payouts, statusFilter, methodFilter, normalizedSearch],
  );

  const payoutPagination = React.useMemo(
    () => paginateRows(filteredPayouts, payoutPage, payoutPageSize),
    [filteredPayouts, payoutPage, payoutPageSize],
  );

  const ledgerEntries = React.useMemo(
    () => ledgerQ.data?.entries ?? [],
    [ledgerQ.data?.entries],
  );
  const ledgerPagination = React.useMemo(
    () => paginateRows(ledgerEntries, ledgerPage, ledgerPageSize),
    [ledgerEntries, ledgerPage, ledgerPageSize],
  );

  const payoutColumns: DataTableColumn<FarmerPayout>[] = [
    {
      key: "payout_number",
      header: "Payout #",
      className: "w-[13%] whitespace-nowrap",
      render: (p) => (
        <span className="font-medium tabular-nums text-foreground">{p.payout_number}</span>
      ),
    },
    {
      key: "farmer",
      header: "Farmer",
      className: "w-[26%]",
      render: (p) => (
        <div className="min-w-0">
          <span className="font-medium text-foreground">{p.farmer_name}</span>{" "}
          <span className="text-xs tabular-nums text-muted-foreground">({p.farmer_code})</span>
        </div>
      ),
    },
    {
      key: "date",
      header: "Date",
      className: "w-[12%] whitespace-nowrap",
      render: (p) => (
        <span className="tabular-nums text-muted-foreground">{p.payout_date}</span>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      className: "w-[14%] whitespace-nowrap",
      render: (p) => (
        <span className="font-semibold tabular-nums text-foreground">{formatMoney(p.amount)}</span>
      ),
    },
    {
      key: "method",
      header: "Method",
      className: "w-[14%] whitespace-nowrap",
      render: (p) => (
        <span className="text-muted-foreground">{formatPaymentMethod(p.payment_method)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-[12%] whitespace-nowrap",
      render: (p) => (
        <StatusBadge variant={statusVariant(p.status)} className="capitalize">
          {p.status}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "w-[9%] whitespace-nowrap text-center",
      render: (p) => {
        const canActApprove = canApprove && p.status === "draft";
        const canActPaid = canApprove && p.status === "approved";
        if (!canActApprove && !canActPaid) {
          return <span className="text-muted-foreground">—</span>;
        }
        return (
          <div className="flex justify-center">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-lg"
                  aria-label={`Actions for ${p.payout_number}`}
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                {canActApprove ? (
                  <DropdownMenuItem
                    disabled={approveMut.isPending}
                    onSelect={() => approveMut.mutate(p.id)}
                    className="cursor-pointer text-primary focus:text-primary"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Approve
                  </DropdownMenuItem>
                ) : null}
                {canActPaid ? (
                  <DropdownMenuItem
                    disabled={markPaidMut.isPending}
                    onSelect={() => markPaidMut.mutate(p.id)}
                    className="cursor-pointer text-primary focus:text-primary"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark Paid
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  const ledgerColumns: DataTableColumn<LedgerEntry>[] = [
    {
      key: "description",
      header: "Description",
      className: "w-[44%]",
      render: (e) => <span className="font-medium text-foreground">{e.description}</span>,
    },
    {
      key: "type",
      header: "Entry Type",
      className: "w-[20%] whitespace-nowrap",
      render: (e) => (
        <StatusBadge variant="neutral" className="capitalize">
          {e.entry_type.replaceAll("_", " ")}
        </StatusBadge>
      ),
    },
    {
      key: "date",
      header: "Recorded",
      className: "w-[20%] whitespace-nowrap",
      render: (e) => (
        <span className="text-xs tabular-nums text-muted-foreground">
          {formatBusinessDateTime(e.created_at)}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      className: "w-[16%] whitespace-nowrap text-right",
      render: (e) => (
        <span className="font-semibold tabular-nums text-foreground">{formatMoney(e.amount)}</span>
      ),
    },
  ];

  const statusTabs = [
    { key: "all", label: "All", count: statusCounts.total },
    { key: "draft", label: "Draft", count: statusCounts.draft },
    { key: "approved", label: "Approved", count: statusCounts.approved },
    { key: "paid", label: "Paid", count: statusCounts.paid },
  ];

  return (
    <AppShell>
      {/* Flat title row matching Invoices / Users / Farmers / Customers */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
          Farmer Payouts
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          {canManage ? (
            <Button
              onClick={() => {
                setError(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Create Payout
            </Button>
          ) : null}
        </div>
      </div>

      {/* 4-column KPI strip with signature teal hero card */}
      {summaryQ.isLoading || payoutsQ.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-[108px] w-full rounded-2xl" />
          <Skeleton className="h-[108px] w-full rounded-2xl" />
          <Skeleton className="h-[108px] w-full rounded-2xl" />
          <Skeleton className="h-[108px] w-full rounded-2xl" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Total Paid to Farmers"
            value={formatMoney(summaryQ.data?.total_farmer_payouts_paid)}
            icon={CheckCircle2}
            variant="hero"
          />
          <KpiCard
            label="Pending Payouts"
            value={formatMoney(summaryQ.data?.pending_farmer_payouts_amount)}
            icon={Clock}
            theme="amber"
          />
          <KpiCard
            label="Paid Settlements"
            value={statusCounts.paid}
            icon={Receipt}
            theme="green"
          />
          <KpiCard
            label="Payout Records"
            value={statusCounts.total}
            icon={IndianRupee}
            theme="teal"
          />
        </div>
      )}

      {/* Create Farmer Payout Dialog */}
      {canManage ? (
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="max-w-lg gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
          >
            <DialogHeader className="border-b border-border px-6 py-4 pr-12">
              <DialogTitle className="text-[17px] font-extrabold text-foreground">
                Create Farmer Payout
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Record a draft payout settlement for approval and ledger posting.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[68vh] overflow-y-auto px-6 py-4">
              <form
                id={CREATE_PAYOUT_FORM_ID}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!farmerId || !amount) {
                    setError("Select a farmer and enter an amount.");
                    return;
                  }
                  createMut.mutate();
                }}
                className="grid gap-4 sm:grid-cols-2"
              >
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-semibold text-foreground">Farmer</label>
                  <Select value={farmerId} onValueChange={setFarmerId}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select Farmer" />
                    </SelectTrigger>
                    <SelectContent>
                      {(farmersQ.data ?? []).map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.full_name} ({f.farmer_code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Payout Date</label>
                  <Input
                    type="date"
                    value={payoutDate}
                    onChange={(e) => setPayoutDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Amount (₹)</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    className="tabular-nums"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Payment Method</label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                      <SelectItem value="upi">UPI</SelectItem>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="cheque">Cheque</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Reference (optional)
                  </label>
                  <Input
                    placeholder="UTR / Cheque #"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </div>
                {error ? (
                  <p role="alert" className="text-xs text-destructive sm:col-span-2">
                    {error}
                  </p>
                ) : null}
              </form>
            </div>
            <DialogFooter className="border-t border-border bg-muted/40 px-6 py-3.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={createMut.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" form={CREATE_PAYOUT_FORM_ID} disabled={createMut.isPending}>
                {createMut.isPending ? "Saving..." : "Create Payout"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {/* Unified Payout Directory Card */}
      {payoutsQ.isError ? (
        <ErrorState
          message={payoutsQ.error.message}
          onRetry={() => void payoutsQ.refetch()}
        />
      ) : (
        <Card className="overflow-hidden rounded-2xl shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5">
              <Receipt className="h-5 w-5 shrink-0 text-primary" />
              <h2 className="text-lg font-bold leading-tight text-foreground">
                Payout Directory
              </h2>
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl bg-muted p-1">
              {statusTabs.map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                      active
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                    <span className="tabular-nums opacity-85">{tab.count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 border-b border-border px-5 py-3 sm:grid-cols-[1fr_180px_180px]">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search payout #, farmer or code"
              className="w-full"
            />

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>

            <Select value={methodFilter} onValueChange={setMethodFilter}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="All Methods" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Methods</SelectItem>
                <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                <SelectItem value="upi">UPI</SelectItem>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="cheque">Cheque</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <DataTable
            columns={payoutColumns}
            data={payoutPagination.items}
            rowKey={(p) => p.id}
            isLoading={payoutsQ.isLoading}
            emptyTitle={
              normalizedSearch || statusFilter !== "all" || methodFilter !== "all"
                ? "No matching payouts"
                : "No payouts recorded yet"
            }
            emptyDescription={
              normalizedSearch || statusFilter !== "all" || methodFilter !== "all"
                ? "Adjust your search or filters to view payouts."
                : "Create a farmer payout to begin settling dues."
            }
            className="rounded-none border-0 shadow-none"
          />

          {filteredPayouts.length > 0 ? (
            <Pagination
              className="border-t border-border"
              page={payoutPagination.page}
              totalPages={payoutPagination.totalPages}
              totalItems={payoutPagination.totalItems}
              pageSize={payoutPageSize}
              onPageChange={setPayoutPage}
              onPageSizeChange={(nextSize) => {
                setPayoutPageSize(nextSize);
                setPayoutPage(1);
              }}
            />
          ) : null}
        </Card>
      )}

      {/* Unified Farmer Ledger Card */}
      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 shrink-0 text-primary" />
            <h2 className="text-lg font-bold leading-tight text-foreground">Farmer Ledger</h2>
          </div>

          <Select value={ledgerFarmerId || "none"} onValueChange={(v) => setLedgerFarmerId(v === "none" ? "" : v)}>
            <SelectTrigger className="w-full sm:w-72">
              <SelectValue placeholder="Select Farmer to View Ledger" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Select Farmer to View Ledger</SelectItem>
              {(farmersQ.data ?? []).map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.full_name} ({f.farmer_code})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {!ledgerFarmerId ? (
          <EmptyState
            title="No farmer selected"
            description="Select a farmer above to inspect their immutable credit/debit ledger."
            className="rounded-none border-0"
          />
        ) : ledgerQ.isError ? (
          <div className="p-5">
            <ErrorState message={ledgerQ.error.message} onRetry={() => void ledgerQ.refetch()} />
          </div>
        ) : ledgerQ.isLoading ? (
          <div className="space-y-3 p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <Skeleton className="h-16 rounded-xl" />
              <Skeleton className="h-16 rounded-xl" />
              <Skeleton className="h-16 rounded-xl" />
            </div>
            <Skeleton className="h-24 rounded-xl" />
          </div>
        ) : ledgerQ.data ? (
          <>
            <div className="grid gap-3 border-b border-border px-5 py-4 sm:grid-cols-3">
              <div className="rounded-xl border bg-muted/25 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Total Credits
                </p>
                <p className="mt-1 text-lg font-extrabold tabular-nums text-foreground">
                  {formatMoney(ledgerQ.data.total_credits)}
                </p>
              </div>
              <div className="rounded-xl border bg-muted/25 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Total Debits
                </p>
                <p className="mt-1 text-lg font-extrabold tabular-nums text-foreground">
                  {formatMoney(ledgerQ.data.total_debits)}
                </p>
              </div>
              <div className="rounded-xl border bg-muted/25 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Net Payable
                </p>
                <p className="mt-1 text-lg font-extrabold tabular-nums text-primary">
                  {formatMoney(ledgerQ.data.net_balance_payable)}
                </p>
              </div>
            </div>

            <DataTable
              columns={ledgerColumns}
              data={ledgerPagination.items}
              rowKey={(e) => e.id}
              emptyTitle="No ledger entries yet"
              emptyDescription="Procurement credits and settled payouts will appear here."
              className="rounded-none border-0 shadow-none"
            />

            {ledgerEntries.length > 0 ? (
              <Pagination
                className="border-t border-border"
                page={ledgerPagination.page}
                totalPages={ledgerPagination.totalPages}
                totalItems={ledgerPagination.totalItems}
                pageSize={ledgerPageSize}
                onPageChange={setLedgerPage}
                onPageSizeChange={(nextSize) => {
                  setLedgerPageSize(nextSize);
                  setLedgerPage(1);
                }}
              />
            ) : null}
          </>
        ) : null}
      </Card>
    </AppShell>
  );
}

export default function PayoutsPage() {
  return (
    <RouteGuard
      requiredPermissions={["finance.read"]}
      allowedCategories={["platform_admin", "internal_staff"]}
    >
      <PayoutsContent />
    </RouteGuard>
  );
}
