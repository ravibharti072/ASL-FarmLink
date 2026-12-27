"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  IndianRupee,
  MoreVertical,
  Plus,
  Printer,
  Receipt,
  Wallet,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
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
  DropdownMenuSeparator,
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
import { cn, todayBusinessISO } from "@/lib/utils";
import { getApiBaseUrl } from "@/config/env";
import { apiClient } from "@/services/api-client";
import { ordersService } from "@/services/orders.service";

const CREATE_INVOICE_FORM_ID = "create-gst-invoice-form";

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

function formatPaise(paise: bigint): string {
  const negative = paise < BigInt(0);
  const abs = negative ? -paise : paise;
  return `${negative ? "-" : ""}${formatIndianWhole(abs / BigInt(100))}.${String(abs % BigInt(100)).padStart(2, "0")}`;
}

function formatMoney(raw: string | undefined): string {
  return `₹${formatPaise(toPaise(raw ?? "0"))}`;
}

function statusVariant(status: string): "success" | "warning" | "destructive" | "neutral" {
  switch (status) {
    case "paid":
      return "success";
    case "cancelled":
      return "destructive";
    case "issued":
    case "partially_paid":
      return "warning";
    default:
      return "neutral";
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function printInvoiceSummary(inv: Invoice) {
  const w = window.open("", "_blank", "width=780,height=640");
  if (!w) return;
  w.opener = null;
  w.document.write(`<!doctype html><html><head><title>${escapeHtml(inv.invoice_number)}</title>
  <style>body{font-family:system-ui,-apple-system,sans-serif;padding:32px;color:#0f172a}
  h1{margin:0 0 4px;font-size:22px}.meta{color:#475569;font-size:13px;margin-bottom:24px}
  table{width:100%;border-collapse:collapse;margin-top:16px}
  th,td{padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:left;font-size:14px}
  .num{text-align:right;font-variant-numeric:tabular-nums}.total{font-weight:700;font-size:16px}</style>
  </head><body>
  <h1>ASL FarmLink — Tax Invoice</h1>
  <div class="meta">Invoice #: <strong>${escapeHtml(inv.invoice_number)}</strong> &middot; Date: ${escapeHtml(inv.invoice_date)} &middot; Status: ${escapeHtml(inv.status.replaceAll("_", " "))}</div>
  <div><strong>Billed To:</strong> ${escapeHtml(inv.customer_name)}</div>
  <div class="meta">GST Type: ${escapeHtml(inv.gst_type.replaceAll("_", " "))}</div>
  <table>
    <thead><tr><th>Summary</th><th class="num">Amount (INR)</th></tr></thead>
    <tbody>
      <tr><td>Subtotal</td><td class="num">${escapeHtml(formatMoney(inv.subtotal))}</td></tr>
      <tr><td>Total Tax (GST)</td><td class="num">${escapeHtml(formatMoney(inv.total_tax))}</td></tr>
      <tr class="total"><td>Invoice Total</td><td class="num">${escapeHtml(formatMoney(inv.total_amount))}</td></tr>
      <tr><td>Amount Paid</td><td class="num">${escapeHtml(formatMoney(inv.amount_paid))}</td></tr>
      <tr class="total"><td>Balance Due</td><td class="num">${escapeHtml(formatMoney(inv.balance_due))}</td></tr>
    </tbody>
  </table>
  <script>window.onload=function(){window.print();}</script>
  </body></html>`);
  w.document.close();
}

interface FinanceSummary {
  total_invoiced: string;
  total_collected: string;
  total_receivable: string;
  open_invoices_count: number;
}

interface Invoice {
  id: string;
  invoice_number: string;
  customer_name: string;
  invoice_date: string;
  status: string;
  gst_type: string;
  subtotal: string;
  total_tax: string;
  total_amount: string;
  amount_paid: string;
  balance_due: string;
}

interface CustomerOption {
  id: string;
  business_name: string;
  customer_code: string;
}

function InvoicesContent() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const searchParams = useSearchParams();
  const prefillOrderId = searchParams.get("order_id");
  const { hasPermission } = useAuth();
  const canManage = hasPermission("finance.manage");

  const [createOpen, setCreateOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [customerId, setCustomerId] = React.useState("");
  const [invoiceDate, setInvoiceDate] = React.useState(todayBusinessISO);
  const [gstType, setGstType] = React.useState("intra_state");
  const [description, setDescription] = React.useState("");
  const [quantity, setQuantity] = React.useState("");
  const [unit, setUnit] = React.useState("kg");
  const [unitPrice, setUnitPrice] = React.useState("");
  const [taxRate, setTaxRate] = React.useState("0");
  const [error, setError] = React.useState<string | null>(null);
  const [prefilledFromOrder, setPrefilledFromOrder] = React.useState<string | null>(null);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  React.useEffect(() => {
    if (!prefillOrderId || prefilledFromOrder === prefillOrderId) return;
    let cancelled = false;
    ordersService
      .getOrder(prefillOrderId)
      .then((order) => {
        if (cancelled) return;
        setCustomerId(order.customer_id);
        setDescription(`Order ${order.order_number} (${order.items.length} items)`);
        setQuantity("1");
        setUnit("order");
        setUnitPrice(order.total_amount);
        setPrefilledFromOrder(prefillOrderId);
        setCreateOpen(true);
      })
      .catch(() => {
        // Ignore if order cannot be loaded
      });
    return () => {
      cancelled = true;
    };
  }, [prefillOrderId, prefilledFromOrder]);

  const summaryQ = useQuery({
    queryKey: ["finance", "summary"],
    queryFn: () => apiClient.get<FinanceSummary>("/finance/summary"),
  });

  const invoicesQ = useQuery({
    queryKey: ["finance", "invoices"],
    queryFn: () => apiClient.get<Invoice[]>("/finance/invoices"),
  });

  const customersQ = useQuery({
    queryKey: ["finance", "options", "customers"],
    queryFn: () => apiClient.get<CustomerOption[]>("/finance/options/customers"),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiClient.post("/finance/invoices", {
        customer_id: customerId,
        invoice_date: invoiceDate,
        gst_type: gstType,
        items: [
          {
            description,
            quantity,
            unit,
            unit_price: unitPrice,
            tax_rate_percent: taxRate || "0",
          },
        ],
      }),
    onSuccess: () => {
      setError(null);
      setDescription("");
      setQuantity("");
      setUnitPrice("");
      setCreateOpen(false);
      void qc.invalidateQueries({ queryKey: ["finance"] });
      notify({
        variant: "success",
        title: "GST Invoice issued",
        description: "The invoice has been created and receivables updated.",
      });
    },
    onError: (err: Error) => setError(err.message),
  });

  const recordPaymentMut = useMutation({
    mutationFn: ({ id, amount }: { id: string; amount: string }) =>
      apiClient.post(`/finance/invoices/${id}/payments`, {
        payment_date: todayBusinessISO(),
        amount,
        payment_method: "bank_transfer",
      }),
    onSuccess: () => {
      setError(null);
      void qc.invalidateQueries({ queryKey: ["finance"] });
      notify({
        variant: "success",
        title: "Payment recorded",
        description: "Invoice marked as paid.",
      });
    },
    onError: (err: Error) =>
      notify({
        variant: "destructive",
        title: "Payment failed",
        description: err.message,
      }),
  });

  const allInvoices = React.useMemo(() => invoicesQ.data ?? [], [invoicesQ.data]);

  const statusCounts = React.useMemo(() => {
    let issued = 0;
    let partiallyPaid = 0;
    let paid = 0;
    for (const inv of allInvoices) {
      if (inv.status === "issued") issued += 1;
      else if (inv.status === "partially_paid") partiallyPaid += 1;
      else if (inv.status === "paid") paid += 1;
    }
    return { total: allInvoices.length, issued, partiallyPaid, paid };
  }, [allInvoices]);

  const ageingBuckets = React.useMemo(() => {
    const todayMs = new Date(todayBusinessISO()).getTime();
    let d0to7 = BigInt(0);
    let d8to15 = BigInt(0);
    let d16to30 = BigInt(0);
    let d30plus = BigInt(0);
    let c0to7 = 0;
    let c8to15 = 0;
    let c16to30 = 0;
    let c30plus = 0;

    for (const inv of allInvoices) {
      if (inv.status === "paid" || inv.status === "cancelled") continue;
      const due = toPaise(inv.balance_due);
      if (due <= BigInt(0)) continue;
      const ageDays = Math.max(
        0,
        Math.floor((todayMs - new Date(inv.invoice_date).getTime()) / 86_400_000),
      );
      if (ageDays <= 7) {
        d0to7 += due;
        c0to7 += 1;
      } else if (ageDays <= 15) {
        d8to15 += due;
        c8to15 += 1;
      } else if (ageDays <= 30) {
        d16to30 += due;
        c16to30 += 1;
      } else {
        d30plus += due;
        c30plus += 1;
      }
    }

    return [
      { label: "0–7 Days", amount: formatPaise(d0to7), count: c0to7, tone: "text-foreground" },
      { label: "8–15 Days", amount: formatPaise(d8to15), count: c8to15, tone: c8to15 > 0 ? "text-warning" : "text-foreground" },
      { label: "16–30 Days", amount: formatPaise(d16to30), count: c16to30, tone: c16to30 > 0 ? "text-warning" : "text-foreground" },
      { label: "30+ Days Overdue", amount: formatPaise(d30plus), count: c30plus, tone: c30plus > 0 ? "text-destructive" : "text-foreground" },
    ];
  }, [allInvoices]);

  const normalizedSearch = search.trim().toLowerCase();
  const filteredInvoices = React.useMemo(
    () =>
      allInvoices.filter((inv) => {
        if (statusFilter !== "all" && inv.status !== statusFilter) return false;
        if (!normalizedSearch) return true;
        return (
          inv.invoice_number.toLowerCase().includes(normalizedSearch) ||
          inv.customer_name.toLowerCase().includes(normalizedSearch)
        );
      }),
    [allInvoices, statusFilter, normalizedSearch],
  );

  React.useEffect(() => {
    setPage(1);
  }, [normalizedSearch, statusFilter]);

  const pagination = React.useMemo(
    () => paginateRows(filteredInvoices, page, pageSize),
    [filteredInvoices, page, pageSize],
  );

  const columns: DataTableColumn<Invoice>[] = [
    {
      key: "invoice_number",
      header: "Invoice #",
      className: "w-[12%] whitespace-nowrap",
      render: (inv) => (
        <span className="font-medium tabular-nums text-foreground">{inv.invoice_number}</span>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      className: "w-[23%]",
      render: (inv) => (
        <span className="block truncate font-medium text-foreground" title={inv.customer_name}>
          {inv.customer_name}
        </span>
      ),
    },
    {
      key: "date",
      header: "Date",
      className: "w-[11%] whitespace-nowrap",
      render: (inv) => (
        <span className="tabular-nums text-muted-foreground">{inv.invoice_date}</span>
      ),
    },
    {
      key: "total",
      header: "Total",
      className: "w-[12%] whitespace-nowrap",
      render: (inv) => (
        <span className="tabular-nums text-foreground">{formatMoney(inv.total_amount)}</span>
      ),
    },
    {
      key: "paid",
      header: "Paid",
      className: "w-[12%] whitespace-nowrap",
      render: (inv) => (
        <span className="tabular-nums text-muted-foreground">{formatMoney(inv.amount_paid)}</span>
      ),
    },
    {
      key: "balance",
      header: "Balance",
      className: "w-[12%] whitespace-nowrap",
      render: (inv) => (
        <span className="font-semibold tabular-nums text-foreground">
          {formatMoney(inv.balance_due)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-[11%] whitespace-nowrap",
      render: (inv) => (
        <StatusBadge variant={statusVariant(inv.status)} className="capitalize">
          {inv.status.replaceAll("_", " ")}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "w-[7%] whitespace-nowrap text-center",
      render: (inv) => (
        <div className="flex justify-center">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-lg"
                aria-label={`Actions for ${inv.invoice_number}`}
              >
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem
                onSelect={() => printInvoiceSummary(inv)}
                className="cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Invoice
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer">
                <a href={`${getApiBaseUrl()}/finance/invoices/${inv.id}/pdf`}>
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </a>
              </DropdownMenuItem>
              {canManage && inv.status !== "paid" && inv.status !== "cancelled" ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={recordPaymentMut.isPending}
                    onSelect={() =>
                      recordPaymentMut.mutate({ id: inv.id, amount: inv.balance_due })
                    }
                    className="cursor-pointer text-primary focus:text-primary"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark Paid
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  const statusTabs = [
    { key: "all", label: "All", count: statusCounts.total },
    { key: "issued", label: "Issued", count: statusCounts.issued },
    { key: "partially_paid", label: "Partially Paid", count: statusCounts.partiallyPaid },
    { key: "paid", label: "Paid", count: statusCounts.paid },
  ];

  return (
    <AppShell>
      {/* Flat title row matching Users / Farmers / Customers / Products */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
          Invoices &amp; GST
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          {canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create GST Invoice
            </Button>
          ) : null}
        </div>
      </div>

      {/* 4-column KPI strip with signature teal hero card */}
      {summaryQ.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-[108px] w-full rounded-2xl" />
          <Skeleton className="h-[108px] w-full rounded-2xl" />
          <Skeleton className="h-[108px] w-full rounded-2xl" />
          <Skeleton className="h-[108px] w-full rounded-2xl" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Total Invoiced"
            value={formatMoney(summaryQ.data?.total_invoiced)}
            icon={Receipt}
            variant="hero"
          />
          <KpiCard
            label="Total Collected"
            value={formatMoney(summaryQ.data?.total_collected)}
            icon={Wallet}
            theme="green"
          />
          <KpiCard
            label="Receivables"
            value={formatMoney(summaryQ.data?.total_receivable)}
            icon={IndianRupee}
            theme="amber"
          />
          <KpiCard
            label="Open Invoices"
            value={summaryQ.data?.open_invoices_count ?? 0}
            icon={FileText}
            theme="teal"
          />
        </div>
      )}

      {/* Receivables Ageing Breakdown */}
      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <div className="flex items-center gap-2 border-b border-border px-5 py-3">
          <Clock className="h-4 w-4 shrink-0 text-primary" />
          <h2 className="text-sm font-bold text-foreground">Receivables Ageing Breakdown</h2>
        </div>
        <div className="grid grid-cols-2 gap-3 p-4 lg:grid-cols-4">
          {ageingBuckets.map((bucket) => (
            <div key={bucket.label} className="rounded-xl border bg-muted/25 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {bucket.label}
              </p>
              <p className={`mt-1 text-lg font-extrabold tabular-nums ${bucket.tone}`}>
                ₹{bucket.amount}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {bucket.count} open {bucket.count === 1 ? "invoice" : "invoices"}
              </p>
            </div>
          ))}
        </div>
      </Card>

      {/* Create GST Invoice Dialog */}
      {canManage ? (
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="max-w-xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
          >
            <DialogHeader className="border-b border-border px-6 py-4 pr-12">
              <DialogTitle className="text-[17px] font-extrabold text-foreground">
                Create GST Invoice
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Issue a GST invoice with automatic CGST/SGST, IGST, or exempt calculation.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[68vh] overflow-y-auto px-6 py-4">
              <form
                id={CREATE_INVOICE_FORM_ID}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!customerId || !description || !quantity || !unitPrice) {
                    setError("Fill customer, item description, quantity, and unit price.");
                    return;
                  }
                  createMut.mutate();
                }}
                className="grid gap-4 sm:grid-cols-2"
              >
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-semibold text-foreground">Customer</label>
                  <Select value={customerId} onValueChange={setCustomerId}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select Customer" />
                    </SelectTrigger>
                    <SelectContent>
                      {(customersQ.data ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.business_name} ({c.customer_code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Invoice Date</label>
                  <Input
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">GST Type</label>
                  <Select value={gstType} onValueChange={setGstType}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="intra_state">Intra-State (CGST + SGST)</SelectItem>
                      <SelectItem value="inter_state">Inter-State (IGST)</SelectItem>
                      <SelectItem value="exempt">Exempt (0% GST)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-semibold text-foreground">
                    Line Item Description
                  </label>
                  <Input
                    placeholder="e.g. Fresh Vegetables Order ORD-00001"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Quantity</label>
                  <Input
                    type="number"
                    step="0.001"
                    placeholder="Qty"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Unit</label>
                  <Input placeholder="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Unit Price (INR)</label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="Unit Price (INR)"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">GST %</label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0, 5, 12, 18"
                    value={taxRate}
                    onChange={(e) => setTaxRate(e.target.value)}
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
              <Button type="submit" form={CREATE_INVOICE_FORM_ID} disabled={createMut.isPending}>
                {createMut.isPending ? "Creating..." : "Issue Invoice"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {/* Unified Invoice Directory Card */}
      {invoicesQ.isError ? (
        <ErrorState
          message={invoicesQ.error.message}
          onRetry={() => void invoicesQ.refetch()}
        />
      ) : (
        <Card className="overflow-hidden rounded-2xl shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5">
              <Receipt className="h-5 w-5 shrink-0 text-primary" />
              <h2 className="text-lg font-bold leading-tight text-foreground">
                Invoice Directory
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

          <div className="grid gap-3 border-b border-border px-5 py-3 sm:grid-cols-[1fr_180px]">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search invoice # or customer"
              className="w-full"
            />

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="issued">Issued</SelectItem>
                <SelectItem value="partially_paid">Partially Paid</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <DataTable
            columns={columns}
            data={pagination.items}
            rowKey={(inv) => inv.id}
            isLoading={invoicesQ.isLoading}
            emptyTitle={
              normalizedSearch || statusFilter !== "all"
                ? "No matching invoices"
                : "No invoices issued yet"
            }
            emptyDescription={
              normalizedSearch || statusFilter !== "all"
                ? "Adjust your search or status filter to view invoices."
                : "Create a GST invoice to start tracking receivables."
            }
            className="rounded-none border-0 shadow-none"
          />

          {filteredInvoices.length > 0 ? (
            <Pagination
              className="border-t border-border"
              page={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.totalItems}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          ) : null}
        </Card>
      )}
    </AppShell>
  );
}

export default function InvoicesPage() {
  return (
    <RouteGuard
      requiredPermissions={["finance.read"]}
      allowedCategories={["platform_admin", "internal_staff"]}
    >
      <React.Suspense fallback={null}>
        <InvoicesContent />
      </React.Suspense>
    </RouteGuard>
  );
}
