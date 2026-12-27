"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  Printer,
  Receipt,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { KpiCard } from "@/components/shared/kpi-card";
import { Pagination, paginateRows } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ordersService } from "@/services/orders.service";
import { reportsService } from "@/services/reports.service";

type ReportTab = "daily" | "pnl" | "gst" | "wastage" | "aging";

function todayISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function monthStartISO() {
  const today = todayISO();
  return `${today.slice(0, 7)}-01`;
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, header: string[], rows: Array<Array<string | number | null | undefined>>) {
  const content = [header.join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const TABS: Array<{ id: ReportTab; label: string; financeOnly?: boolean }> = [
  { id: "daily", label: "Daily Orders" },
  { id: "pnl", label: "P&L & Margin", financeOnly: true },
  { id: "gst", label: "GST Register (GSTR-1)", financeOnly: true },
  { id: "wastage", label: "Wastage & QC", financeOnly: true },
  { id: "aging", label: "Receivables & Payables", financeOnly: true },
];

export default function AdminReportsPage() {
  const { hasPermission } = useAuth();
  const canViewBusinessReports =
    hasPermission("reports.read") || hasPermission("finance.read");

  const [activeTab, setActiveTab] = React.useState<ReportTab>("daily");
  const [targetDate, setTargetDate] = React.useState(todayISO);
  const [startDate, setStartDate] = React.useState(monthStartISO);
  const [endDate, setEndDate] = React.useState(todayISO);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  React.useEffect(() => {
    setPage(1);
  }, [targetDate, activeTab, startDate, endDate]);

  const summaryQuery = useQuery({
    queryKey: ["admin-order-daily-summary", targetDate],
    queryFn: () => ordersService.getDailySummary(targetDate),
    enabled: activeTab === "daily",
  });

  const pnlQuery = useQuery({
    queryKey: ["reports-pnl", startDate, endDate],
    queryFn: () => reportsService.getPnL(startDate, endDate),
    enabled: canViewBusinessReports && activeTab === "pnl",
  });

  const gstQuery = useQuery({
    queryKey: ["reports-gst", startDate, endDate],
    queryFn: () => reportsService.getGstRegister(startDate, endDate),
    enabled: canViewBusinessReports && activeTab === "gst",
  });

  const wastageQuery = useQuery({
    queryKey: ["reports-wastage", startDate, endDate],
    queryFn: () => reportsService.getWastage(startDate, endDate),
    enabled: canViewBusinessReports && activeTab === "wastage",
  });

  const agingQuery = useQuery({
    queryKey: ["reports-payables-receivables"],
    queryFn: () => reportsService.getPayablesReceivables(),
    enabled: canViewBusinessReports && activeTab === "aging",
  });

  const summary = summaryQuery.data;
  const sortedProductTotals = React.useMemo(
    () =>
      [...(summary?.product_totals ?? [])].sort((a, b) =>
        a.product_code.localeCompare(b.product_code),
      ),
    [summary?.product_totals],
  );
  const pagination = React.useMemo(
    () => paginateRows(sortedProductTotals, page, pageSize),
    [sortedProductTotals, page, pageSize],
  );

  const visibleTabs = TABS.filter((t) => !t.financeOnly || canViewBusinessReports);

  return (
    <RouteGuard
      requiredPermissions={["orders.read"]}
      allowedCategories={["platform_admin", "internal_staff"]}
    >
      <AppShell>
        <div className="space-y-5">
          {/* Flat title row */}
          <div className="flex min-h-[38px] flex-wrap items-center justify-between gap-3">
            <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
              Reports
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              {activeTab === "daily" ? (
                <Input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="h-[38px] w-40"
                />
              ) : activeTab !== "aging" ? (
                <>
                  <Input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="h-[38px] w-40"
                  />
                  <span className="text-xs text-muted-foreground">to</span>
                  <Input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="h-[38px] w-40"
                  />
                </>
              ) : null}
              <Button variant="outline" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print
              </Button>
              {activeTab === "daily" ? (
                <Button
                  variant="outline"
                  disabled={!summary}
                  onClick={() => {
                    if (!summary) return;
                    downloadCsv(
                      `order-summary-${summary.target_date}.csv`,
                      [
                        "product_code",
                        "product_name",
                        "hindi_name",
                        "unit",
                        "total_quantity",
                        "order_count",
                        "total_sales_amount",
                      ],
                      sortedProductTotals.map((p) => [
                        p.product_code,
                        p.product_name,
                        p.hindi_name,
                        p.unit,
                        p.total_quantity,
                        p.order_count,
                        p.total_sales_amount,
                      ]),
                    );
                  }}
                >
                  <Download className="h-4 w-4" />
                  Export CSV
                </Button>
              ) : null}
              {activeTab === "gst" && gstQuery.data ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    const d = gstQuery.data!;
                    downloadCsv(
                      `gst-register-${d.start_date}-to-${d.end_date}.csv`,
                      [
                        "invoice_number",
                        "invoice_date",
                        "customer_code",
                        "customer_name",
                        "customer_gstin",
                        "gst_type",
                        "hsn_codes",
                        "taxable_subtotal",
                        "cgst_amount",
                        "sgst_amount",
                        "igst_amount",
                        "total_tax",
                        "total_amount",
                        "amount_paid",
                        "balance_due",
                        "status",
                      ],
                      d.invoices.map((r) => [
                        r.invoice_number,
                        r.invoice_date,
                        r.customer_code,
                        r.customer_name,
                        r.customer_gstin,
                        r.gst_type,
                        r.hsn_codes,
                        r.subtotal,
                        r.cgst_amount,
                        r.sgst_amount,
                        r.igst_amount,
                        r.total_tax,
                        r.total_amount,
                        r.amount_paid,
                        r.balance_due,
                        r.status,
                      ]),
                    );
                  }}
                >
                  <Download className="h-4 w-4" />
                  Export GSTR-1 CSV
                </Button>
              ) : null}
              {activeTab === "wastage" && wastageQuery.data ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    const d = wastageQuery.data!;
                    downloadCsv(
                      `wastage-report-${d.start_date}-to-${d.end_date}.csv`,
                      [
                        "product_code",
                        "product_name",
                        "unit",
                        "wastage_quantity",
                        "qc_reject_quantity",
                        "total_loss_quantity",
                        "event_count",
                      ],
                      d.by_product.map((r) => [
                        r.product_code,
                        r.product_name,
                        r.unit,
                        r.wastage_quantity,
                        r.qc_reject_quantity,
                        r.total_loss_quantity,
                        r.event_count,
                      ]),
                    );
                  }}
                >
                  <Download className="h-4 w-4" />
                  Export CSV
                </Button>
              ) : null}
            </div>
          </div>

          {/* Segmented report tabs */}
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-muted/30 p-1">
            {visibleTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === tab.id
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: DAILY ORDER SUMMARY */}
          {activeTab === "daily" && summary ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Total Active Orders"
                  value={summary.total_orders}
                  icon={ShoppingCart}
                  variant="hero"
                />
                <KpiCard
                  label="Pending Orders"
                  value={summary.pending_orders}
                  icon={Clock}
                  theme="amber"
                />
                <KpiCard
                  label="Confirmed & Beyond"
                  value={summary.confirmed_orders}
                  icon={CheckCircle2}
                  theme="green"
                />
                <KpiCard
                  label="Total Sales"
                  value={`₹${summary.total_sales_amount}`}
                  icon={IndianRupee}
                  theme="teal"
                />
              </div>
              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <div className="flex items-start gap-2.5 border-b border-border px-5 py-4">
                  <BarChart3 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <h2 className="text-lg font-bold leading-tight text-foreground">
                      Daily Order Summary
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Product-wise ordered quantities for demand consolidation ({summary.target_date}).
                    </p>
                  </div>
                </div>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-5 py-3">Product ID</th>
                          <th className="px-4 py-3">Product</th>
                          <th className="px-4 py-3">Total Quantity</th>
                          <th className="px-4 py-3">Order Count</th>
                          <th className="px-5 py-3 text-right">Total Sales</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {pagination.items.map((item) => (
                          <tr key={item.product_id} className="hover:bg-muted/30">
                            <td className="px-5 py-3 font-medium tabular-nums">
                              {item.product_code}
                            </td>
                            <td className="px-4 py-3 font-medium">
                              {item.product_name}{" "}
                              <span className="text-muted-foreground">({item.hindi_name})</span>
                            </td>
                            <td className="px-4 py-3 font-semibold tabular-nums">
                              {item.total_quantity} {item.unit}
                            </td>
                            <td className="px-4 py-3 tabular-nums text-muted-foreground">
                              {item.order_count}
                            </td>
                            <td className="px-5 py-3 text-right font-semibold tabular-nums">
                              ₹{item.total_sales_amount}
                            </td>
                          </tr>
                        ))}
                        {sortedProductTotals.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-5 py-10 text-center text-sm text-muted-foreground">
                              No orders scheduled for {summary.target_date}.
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    className="border-t border-border"
                    page={pagination.page}
                    totalPages={pagination.totalPages}
                    totalItems={pagination.totalItems}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(n) => {
                      setPageSize(n);
                      setPage(1);
                    }}
                  />
                </CardContent>
              </Card>
            </>
          ) : null}

          {/* TAB 2: P&L & MARGIN */}
          {activeTab === "pnl" && pnlQuery.data ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Order Revenue"
                  value={`₹${pnlQuery.data.order_revenue}`}
                  icon={IndianRupee}
                  variant="hero"
                />
                <KpiCard
                  label="Procurement Cost"
                  value={`₹${pnlQuery.data.procurement_cost}`}
                  icon={ShoppingCart}
                  theme="amber"
                />
                <KpiCard
                  label="Gross Margin"
                  value={`₹${pnlQuery.data.gross_margin_amount}`}
                  icon={TrendingUp}
                  theme="green"
                />
                <KpiCard
                  label="Margin %"
                  value={`${pnlQuery.data.gross_margin_percent}%`}
                  icon={BarChart3}
                  theme="teal"
                />
              </div>
              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="text-lg font-bold text-foreground">Cashflow & Billing Breakdown</h2>
                  <p className="text-xs text-muted-foreground">
                    {pnlQuery.data.start_date} to {pnlQuery.data.end_date} ·{" "}
                    {pnlQuery.data.order_count} orders · {pnlQuery.data.po_count} purchase orders ·{" "}
                    {pnlQuery.data.invoice_count} invoices
                  </p>
                </div>
                <CardContent className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    ["Invoiced Subtotal (Ex-Tax)", `₹${pnlQuery.data.invoiced_subtotal}`],
                    ["Invoiced GST Tax", `₹${pnlQuery.data.invoiced_tax}`],
                    ["Invoiced Total (Incl. Tax)", `₹${pnlQuery.data.invoiced_total}`],
                    ["Customer Collections Received", `₹${pnlQuery.data.collections_received}`],
                    ["Farmer Payouts Paid", `₹${pnlQuery.data.farmer_payouts_paid}`],
                    [
                      "Net Cashflow (In − Out)",
                      `₹${(
                        Number(pnlQuery.data.collections_received) -
                        Number(pnlQuery.data.farmer_payouts_paid)
                      ).toFixed(2)}`,
                    ],
                  ].map(([label, val]) => (
                    <div
                      key={label}
                      className="rounded-xl border border-border bg-muted/20 px-4 py-3"
                    >
                      <p className="text-xs text-muted-foreground">{label}</p>
                      <p className="mt-1 text-lg font-bold tabular-nums text-foreground">{val}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </>
          ) : null}

          {/* TAB 3: GST REGISTER (GSTR-1) */}
          {activeTab === "gst" && gstQuery.data ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Taxable Subtotal"
                  value={`₹${gstQuery.data.subtotal_total}`}
                  icon={Receipt}
                  variant="hero"
                />
                <KpiCard
                  label="CGST + SGST"
                  value={`₹${(Number(gstQuery.data.cgst_total) + Number(gstQuery.data.sgst_total)).toFixed(2)}`}
                  icon={IndianRupee}
                  theme="amber"
                />
                <KpiCard
                  label="IGST"
                  value={`₹${gstQuery.data.igst_total}`}
                  icon={IndianRupee}
                  theme="teal"
                />
                <KpiCard
                  label="Total Invoice Value"
                  value={`₹${gstQuery.data.invoice_total}`}
                  icon={CheckCircle2}
                  theme="green"
                />
              </div>
              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="text-lg font-bold text-foreground">HSN Summary</h2>
                </div>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-5 py-3">HSN Code</th>
                          <th className="px-4 py-3">GST %</th>
                          <th className="px-4 py-3">Qty</th>
                          <th className="px-4 py-3 text-right">Taxable</th>
                          <th className="px-4 py-3 text-right">Tax</th>
                          <th className="px-5 py-3 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {gstQuery.data.hsn_summary.map((h) => (
                          <tr key={`${h.hsn_code}-${h.tax_rate_percent}`}>
                            <td className="px-5 py-3 font-medium">{h.hsn_code}</td>
                            <td className="px-4 py-3 tabular-nums">{h.tax_rate_percent}%</td>
                            <td className="px-4 py-3 tabular-nums">{h.total_quantity}</td>
                            <td className="px-4 py-3 text-right tabular-nums">₹{h.taxable_amount}</td>
                            <td className="px-4 py-3 text-right tabular-nums">₹{h.tax_amount}</td>
                            <td className="px-5 py-3 text-right font-semibold tabular-nums">₹{h.line_total}</td>
                          </tr>
                        ))}
                        {gstQuery.data.hsn_summary.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-5 py-8 text-center text-xs text-muted-foreground">
                              No invoices in selected date range.
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="text-lg font-bold text-foreground">
                    Invoice Sales Register ({gstQuery.data.invoice_count})
                  </h2>
                </div>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-5 py-3">Invoice</th>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3">Customer / GSTIN</th>
                          <th className="px-4 py-3 text-right">Taxable</th>
                          <th className="px-4 py-3 text-right">Tax</th>
                          <th className="px-4 py-3 text-right">Total</th>
                          <th className="px-5 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {gstQuery.data.invoices.map((inv) => (
                          <tr key={inv.invoice_id}>
                            <td className="px-5 py-3 font-medium tabular-nums">
                              {inv.invoice_number}
                            </td>
                            <td className="px-4 py-3 tabular-nums">{inv.invoice_date}</td>
                            <td className="px-4 py-3">
                              <div className="font-medium">{inv.customer_name}</div>
                              <div className="text-xs text-muted-foreground">
                                {inv.customer_gstin || "Unregistered / B2C"}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums">₹{inv.subtotal}</td>
                            <td className="px-4 py-3 text-right tabular-nums">₹{inv.total_tax}</td>
                            <td className="px-4 py-3 text-right font-semibold tabular-nums">
                              ₹{inv.total_amount}
                            </td>
                            <td className="px-5 py-3">
                              <StatusBadge variant={inv.status === "paid" ? "success" : "warning"}>
                                {inv.status.replaceAll("_", " ")}
                              </StatusBadge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : null}

          {/* TAB 4: WASTAGE & QC */}
          {activeTab === "wastage" && wastageQuery.data ? (
            <Card className="overflow-hidden rounded-2xl shadow-sm">
              <div className="flex items-start gap-2.5 border-b border-border px-5 py-4">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                <div>
                  <h2 className="text-lg font-bold text-foreground">
                    Wastage & QC Rejections ({wastageQuery.data.total_events} events)
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {wastageQuery.data.start_date} to {wastageQuery.data.end_date}
                  </p>
                </div>
              </div>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-5 py-3">Product ID</th>
                        <th className="px-4 py-3">Product</th>
                        <th className="px-4 py-3 text-right">Wastage</th>
                        <th className="px-4 py-3 text-right">QC Reject</th>
                        <th className="px-4 py-3 text-right">Total Loss</th>
                        <th className="px-5 py-3 text-right">Events</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {wastageQuery.data.by_product.map((row) => (
                        <tr key={`${row.product_id}-${row.unit}`}>
                          <td className="px-5 py-3 font-medium tabular-nums">{row.product_code}</td>
                          <td className="px-4 py-3 font-medium">{row.product_name}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {row.wastage_quantity} {row.unit}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {row.qc_reject_quantity} {row.unit}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-destructive">
                            {row.total_loss_quantity} {row.unit}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums">{row.event_count}</td>
                        </tr>
                      ))}
                      {wastageQuery.data.by_product.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-5 py-10 text-center text-xs text-muted-foreground">
                            No wastage or QC rejection events recorded in this date range.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* TAB 5: RECEIVABLES & PAYABLES */}
          {activeTab === "aging" && agingQuery.data ? (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <KpiCard
                  label="Total Customer Receivables"
                  value={`₹${agingQuery.data.total_receivables}`}
                  icon={Receipt}
                  variant="hero"
                />
                <KpiCard
                  label="Overdue Receivables"
                  value={`₹${agingQuery.data.overdue_receivables}`}
                  icon={AlertTriangle}
                  theme="amber"
                />
                <KpiCard
                  label="Total Farmer Payables"
                  value={`₹${agingQuery.data.total_farmer_payables}`}
                  icon={Wallet}
                  theme="teal"
                />
              </div>
              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="text-lg font-bold text-foreground">
                    Customer Receivables Aging (as of {agingQuery.data.as_of_date})
                  </h2>
                </div>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-5 py-3">Customer</th>
                          <th className="px-4 py-3 text-right">Current</th>
                          <th className="px-4 py-3 text-right">1–30 d</th>
                          <th className="px-4 py-3 text-right">31–60 d</th>
                          <th className="px-4 py-3 text-right">60+ d</th>
                          <th className="px-5 py-3 text-right">Total Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {agingQuery.data.receivables.map((c) => (
                          <tr key={c.customer_id}>
                            <td className="px-5 py-3">
                              <div className="font-medium">{c.customer_name}</div>
                              <div className="text-xs text-muted-foreground">
                                {c.customer_code} · {c.unpaid_invoices} invoice(s)
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums">₹{c.current_amount}</td>
                            <td className="px-4 py-3 text-right tabular-nums">₹{c.days_1_30}</td>
                            <td className="px-4 py-3 text-right tabular-nums">₹{c.days_31_60}</td>
                            <td className="px-4 py-3 text-right tabular-nums text-destructive">
                              ₹{c.days_60_plus}
                            </td>
                            <td className="px-5 py-3 text-right font-semibold tabular-nums">
                              ₹{c.total_balance_due}
                            </td>
                          </tr>
                        ))}
                        {agingQuery.data.receivables.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-5 py-8 text-center text-xs text-muted-foreground">
                              No unpaid customer receivables.
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="text-lg font-bold text-foreground">Farmer Payables Summary</h2>
                </div>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-5 py-3">Farmer</th>
                          <th className="px-4 py-3 text-right">Total Credited</th>
                          <th className="px-4 py-3 text-right">Total Paid</th>
                          <th className="px-5 py-3 text-right">Net Payable</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {agingQuery.data.payables.map((f) => (
                          <tr key={f.farmer_id}>
                            <td className="px-5 py-3">
                              <div className="font-medium">{f.farmer_name}</div>
                              <div className="text-xs text-muted-foreground">{f.farmer_code}</div>
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums">₹{f.total_credited}</td>
                            <td className="px-4 py-3 text-right tabular-nums">₹{f.total_paid}</td>
                            <td className="px-5 py-3 text-right font-semibold tabular-nums">
                              ₹{f.net_payable}
                            </td>
                          </tr>
                        ))}
                        {agingQuery.data.payables.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-5 py-8 text-center text-xs text-muted-foreground">
                              No farmer ledger entries recorded yet.
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : null}
        </div>
      </AppShell>
    </RouteGuard>
  );
}
