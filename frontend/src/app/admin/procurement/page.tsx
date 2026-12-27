"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Eye,
  IndianRupee,
  MoreVertical,
  Package,
  Plus,
  Send,
  SlidersHorizontal,
  Sprout,
  Truck,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { KpiCard } from "@/components/shared/kpi-card";
import { Pagination, paginateRows } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { SearchInput } from "@/components/shared/search-input";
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
import { useToast } from "@/components/ui/toast";
import { NewPurchaseOrderDialog } from "@/features/procurement/new-purchase-order-dialog";
import { PurchaseOrderDetailDialog } from "@/features/procurement/purchase-order-detail-dialog";
import { addDaysBusinessISO, cn } from "@/lib/utils";
import { procurementService } from "@/services/procurement.service";

type SectionTab = "demand" | "purchase-orders";
type DemandTab = "all" | "shortage" | "covered";

function poVariant(status: string): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (status === "confirmed" || status === "received") return "success";
  if (status === "cancelled") return "destructive";
  if (status === "awaiting_confirmation" || status === "partially_confirmed") return "warning";
  return "default";
}

function formatStatusLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatInr(raw: string | number | null | undefined): string {
  const num = Number(raw ?? 0);
  if (!Number.isFinite(num)) return "₹0.00";
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function tomorrowISO() {
  return addDaysBusinessISO(1);
}

export default function DailyDemandPlanningPage() {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const canManage = hasPermission("procurement.manage");
  const queryClient = useQueryClient();

  const [sectionTab, setSectionTab] = React.useState<SectionTab>("demand");
  const [targetDate, setTargetDate] = React.useState(tomorrowISO);
  const [statusTab, setStatusTab] = React.useState<DemandTab>("all");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  const [poSearch, setPoSearch] = React.useState("");
  const [poStatusFilter, setPoStatusFilter] = React.useState("");
  const [poResponseFilter, setPoResponseFilter] = React.useState("");
  const [poDateFilter, setPoDateFilter] = React.useState("");
  const [poPage, setPoPage] = React.useState(1);
  const [poPageSize, setPoPageSize] = React.useState(10);

  const [newPoOpen, setNewPoOpen] = React.useState(false);
  const [newPoProductId, setNewPoProductId] = React.useState("");
  const [viewingPoId, setViewingPoId] = React.useState<string | null>(null);
  const [adjusting, setAdjusting] = React.useState<{
    productId: string;
    productName: string;
    adjustedQuantity: string;
    reason: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const demandQuery = useQuery({
    queryKey: ["procurement-demand", targetDate],
    queryFn: () => procurementService.getDailyDemand(targetDate),
  });

  const posQuery = useQuery({
    queryKey: [
      "purchase-orders",
      poSearch,
      poStatusFilter,
      poResponseFilter,
      poDateFilter,
      poPage,
      poPageSize,
    ],
    queryFn: () =>
      procurementService.listPurchaseOrders({
        search: poSearch || undefined,
        status: poStatusFilter || undefined,
        farmer_response: poResponseFilter || undefined,
        demand_date: poDateFilter || undefined,
        page: poPage,
        page_size: poPageSize,
      }),
    enabled: sectionTab === "purchase-orders",
  });

  const adjustMutation = useMutation({
    mutationFn: () => {
      if (!adjusting) throw new Error("No product selected.");
      return procurementService.adjustDemand({
        target_date: targetDate,
        product_id: adjusting.productId,
        adjusted_quantity: adjusting.adjustedQuantity,
        reason: adjusting.reason,
      });
    },
    onSuccess: () => {
      setErrorMsg(null);
      setAdjusting(null);
      queryClient.invalidateQueries({ queryKey: ["procurement-demand", targetDate] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const demand = demandQuery.data;
  const allItems = React.useMemo(() => demand?.items ?? [], [demand]);
  const shortageCount = React.useMemo(
    () => allItems.filter((i) => Number(i.remaining_shortage) > 0).length,
    [allItems],
  );
  const coveredCount = Math.max(0, allItems.length - shortageCount);

  const filteredItems = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems
      .filter((i) => {
        const hasShortage = Number(i.remaining_shortage) > 0;
        if (statusTab === "shortage" && !hasShortage) return false;
        if (statusTab === "covered" && hasShortage) return false;
        if (!q) return true;
        return (
          i.product_name.toLowerCase().includes(q) ||
          i.hindi_name.toLowerCase().includes(q) ||
          i.product_code.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.product_code.localeCompare(b.product_code));
  }, [allItems, statusTab, search]);

  React.useEffect(() => {
    setPage(1);
  }, [targetDate, statusTab, search]);

  React.useEffect(() => {
    setPoPage(1);
  }, [poSearch, poStatusFilter, poResponseFilter, poDateFilter]);

  const pagination = React.useMemo(
    () => paginateRows(filteredItems, page, pageSize),
    [filteredItems, page, pageSize],
  );

  const tabs: { key: DemandTab; label: string; count: number }[] = [
    { key: "all", label: "All", count: allItems.length },
    { key: "shortage", label: "Shortage", count: shortageCount },
    { key: "covered", label: "Covered", count: coveredCount },
  ];

  const poStatusTabs = [
    { key: "", label: "All" },
    { key: "draft", label: "Draft" },
    { key: "awaiting_confirmation", label: "Awaiting" },
    { key: "confirmed", label: "Confirmed" },
    { key: "received", label: "Received" },
  ];

  const pos = React.useMemo(() => posQuery.data?.data ?? [], [posQuery.data]);
  const poMeta = posQuery.data?.meta;
  const hasPoFilters = Boolean(poSearch || poStatusFilter || poResponseFilter || poDateFilter);

  const poAwaitingCount = React.useMemo(
    () =>
      pos.filter((p) => p.status === "awaiting_confirmation" || p.status === "draft").length,
    [pos],
  );
  const poConfirmedCount = React.useMemo(
    () =>
      pos.filter((p) =>
        ["confirmed", "partially_confirmed", "ready_for_collection", "received"].includes(
          p.status,
        ),
      ).length,
    [pos],
  );
  const poTotalValue = React.useMemo(
    () =>
      pos
        .filter((p) => p.status !== "cancelled")
        .reduce((sum, p) => sum + Number(p.total_amount || 0), 0),
    [pos],
  );

  const poTransitionMutation = useMutation({
    mutationFn: (vars: {
      id: string;
      to_status: "awaiting_confirmation" | "ready_for_collection" | "received";
    }) => procurementService.transitionPurchaseOrder(vars.id, { to_status: vars.to_status }),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["procurement-demand"] });
      notify({
        title: "Purchase order updated",
        description: `Status changed to ${formatStatusLabel(vars.to_status)}.`,
        variant: "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Failed to update PO", description: err.message, variant: "destructive" });
    },
  });

  const handleExportCsv = () => {
    if (sectionTab === "demand") {
      const header =
        "product_code,product_name,hindi_name,unit,customer_demand,effective_demand,confirmed_po,pending_po,shortage,estimated_cost";
      const rows = filteredItems.map((r) =>
        [
          csvCell(r.product_code),
          csvCell(r.product_name),
          csvCell(r.hindi_name),
          csvCell(r.unit),
          csvCell(r.customer_demand),
          csvCell(r.effective_demand),
          csvCell(r.confirmed_procurement_qty),
          csvCell(r.pending_procurement_qty),
          csvCell(r.remaining_shortage),
          csvCell(r.estimated_procurement_cost),
        ].join(","),
      );
      const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `procurement-demand-${targetDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const header =
      "po_number,farmer_code,farmer_name,demand_date,expected_collection_date,total_amount,status,farmer_response";
    const rows = pos.map((p) =>
      [
        csvCell(p.po_number),
        csvCell(p.farmer_code),
        csvCell(p.farmer_name),
        csvCell(p.demand_date),
        csvCell(p.expected_collection_date),
        csvCell(p.total_amount),
        csvCell(p.status),
        csvCell(p.farmer_response),
      ].join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `purchase-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <RouteGuard
      requiredPermissions={["procurement.read"]}
      allowedCategories={["platform_admin", "internal_staff"]}
    >
      <AppShell>
        <div className="space-y-5">
          {/* Flat ASL-Eats title row matching Pricing / Orders / Farmers */}
          <div className="flex min-h-[38px] flex-wrap items-center justify-between gap-3">
            <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
              Procurement
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={sectionTab === "demand" ? filteredItems.length === 0 : pos.length === 0}
                onClick={handleExportCsv}
              >
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
              {canManage ? (
                <Button
                  type="button"
                  onClick={() => {
                    setNewPoProductId("");
                    setNewPoOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  New Purchase Order
                </Button>
              ) : null}
            </div>
          </div>

          {errorMsg ? (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
              {errorMsg}
            </div>
          ) : null}

          {sectionTab === "demand" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="Products in Demand"
                value={demand?.total_products ?? 0}
                icon={Package}
                variant="hero"
              />
              <KpiCard
                label="Fully Covered"
                value={demand ? Math.max(0, demand.total_products - demand.total_shortage_items) : 0}
                icon={CheckCircle2}
                theme="green"
              />
              <KpiCard
                label="Items With Shortage"
                value={demand?.total_shortage_items ?? 0}
                icon={AlertTriangle}
                theme="red"
                valueClassName={
                  (demand?.total_shortage_items ?? 0) > 0 ? "text-destructive" : undefined
                }
              />
              <KpiCard
                label="Est. Shortage Cost"
                value={formatInr(demand?.total_estimated_cost ?? "0.00")}
                icon={IndianRupee}
                theme="amber"
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="Total POs"
                value={poMeta?.total_items ?? pos.length}
                icon={ClipboardList}
                variant="hero"
              />
              <KpiCard
                label="Confirmed & Beyond"
                value={poConfirmedCount}
                icon={CheckCircle2}
                theme="green"
              />
              <KpiCard
                label="Draft / Awaiting"
                value={poAwaitingCount}
                icon={Clock}
                theme="amber"
              />
              <KpiCard
                label="Page PO Value"
                value={formatInr(poTotalValue)}
                icon={IndianRupee}
                theme="teal"
              />
            </div>
          )}

          <Dialog
            open={Boolean(adjusting)}
            onOpenChange={(nextOpen) => {
              if (!nextOpen && !adjustMutation.isPending) {
                setAdjusting(null);
              }
            }}
          >
            <DialogContent
              onOpenAutoFocus={(e) => e.preventDefault()}
              className="max-w-lg gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
            >
              <DialogHeader className="border-b border-border px-6 py-4 pr-12">
                <DialogTitle className="text-[17px] font-extrabold text-foreground">
                  Adjust Procurement Requirement
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {adjusting ? (
                    <>
                      Override effective demand for{" "}
                      <strong className="text-foreground">{adjusting.productName}</strong> on{" "}
                      {targetDate} with a recorded operational reason.
                    </>
                  ) : null}
                </DialogDescription>
              </DialogHeader>

              {adjusting ? (
                <form
                  id="adjust-demand-modal-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (adjusting.reason.trim().length < 3) return;
                    adjustMutation.mutate();
                  }}
                  className="space-y-4 px-6 py-5"
                >
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">
                      Adjusted Quantity <span className="text-destructive">*</span>
                    </label>
                    <Input
                      type="number"
                      step="0.5"
                      min="0"
                      value={adjusting.adjustedQuantity}
                      onChange={(e) =>
                        setAdjusting({ ...adjusting, adjustedQuantity: e.target.value })
                      }
                      className="tabular-nums"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">
                      Reason <span className="text-destructive">*</span>
                    </label>
                    <Input
                      value={adjusting.reason}
                      onChange={(e) => setAdjusting({ ...adjusting, reason: e.target.value })}
                      placeholder="e.g. Buffer for expected walk-in hotel orders"
                      required
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Minimum 3 characters required for audit tracking.
                    </p>
                  </div>
                </form>
              ) : null}

              <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  disabled={adjustMutation.isPending}
                  onClick={() => setAdjusting(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="adjust-demand-modal-form"
                  disabled={
                    !adjusting ||
                    adjustMutation.isPending ||
                    adjusting.reason.trim().length < 3
                  }
                >
                  {adjustMutation.isPending ? "Saving..." : "Save Adjustment"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Unified directory card matching Pricing Engine */}
          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                {sectionTab === "demand" ? (
                  <Sprout className="h-5 w-5 shrink-0 text-primary" />
                ) : (
                  <ClipboardList className="h-5 w-5 shrink-0 text-primary" />
                )}
                <h2 className="text-lg font-bold leading-tight text-foreground">
                  {sectionTab === "demand" ? "Demand Directory" : "Purchase Order Directory"}
                </h2>
              </div>

              <div className="inline-flex items-center gap-1 rounded-xl bg-muted p-1">
                <button
                  type="button"
                  onClick={() => setSectionTab("demand")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                    sectionTab === "demand"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Sprout className="h-3.5 w-3.5" />
                  <span>Demand Directory</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSectionTab("purchase-orders")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                    sectionTab === "purchase-orders"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <ClipboardList className="h-3.5 w-3.5" />
                  <span>Purchase Orders</span>
                </button>
              </div>
            </div>

            {sectionTab === "demand" ? (
              <>
                <div className="flex min-h-[62px] flex-wrap items-center gap-3 border-b border-border bg-card px-5 py-3">
                  <SearchInput
                    value={search}
                    onChange={setSearch}
                    placeholder="Search product name, Hindi name or code..."
                    className="min-w-[220px] flex-1"
                  />
                  <div className="inline-flex items-center gap-1 rounded-xl bg-muted p-1">
                    {tabs.map((tab) => {
                      const active = statusTab === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setStatusTab(tab.key)}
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
                  <Input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="h-9 sm:w-44"
                  />
                </div>

                <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] table-fixed border-collapse text-left text-[13px]">
                  <thead className="border-b bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="w-[10%] whitespace-nowrap px-4 py-3">Product ID</th>
                      <th className="w-[20%] whitespace-nowrap px-4 py-3">Product</th>
                      <th className="w-[11%] whitespace-nowrap px-3 py-3">Customer Demand</th>
                      <th className="w-[11%] whitespace-nowrap px-3 py-3">Effective Req</th>
                      <th className="w-[10%] whitespace-nowrap px-3 py-3">Confirmed PO</th>
                      <th className="w-[10%] whitespace-nowrap px-3 py-3">Pending PO</th>
                      <th className="w-[11%] whitespace-nowrap px-3 py-3">Shortage</th>
                      <th className="w-[10%] whitespace-nowrap px-3 py-3">Est. Cost</th>
                      <th className="w-[7%] whitespace-nowrap px-3 py-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {pagination.items.map((row) => {
                      const hasShortage = Number(row.remaining_shortage) > 0;
                      return (
                        <tr key={row.product_id} className="transition-colors hover:bg-muted/30">
                          <td className="whitespace-nowrap px-4 py-3 align-middle font-medium tabular-nums text-foreground">
                            {row.product_code}
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="truncate font-medium text-foreground">
                              {row.product_name} ({row.hindi_name})
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle tabular-nums text-muted-foreground">
                            {row.customer_demand} {row.unit}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle font-medium tabular-nums text-foreground">
                            {row.effective_demand} {row.unit}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle tabular-nums text-muted-foreground">
                            {row.confirmed_procurement_qty} {row.unit}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle tabular-nums text-muted-foreground">
                            {row.pending_procurement_qty} {row.unit}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle">
                            <StatusBadge variant={hasShortage ? "destructive" : "success"}>
                              {row.remaining_shortage} {row.unit}
                            </StatusBadge>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle font-medium tabular-nums text-foreground">
                            {formatInr(row.estimated_procurement_cost)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-center align-middle">
                            {canManage ? (
                              <div className="flex justify-center">
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 rounded-lg"
                                      aria-label={`Actions for ${row.product_name}`}
                                    >
                                      <MoreVertical className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-40">
                                    <DropdownMenuItem
                                      onSelect={() =>
                                        setAdjusting({
                                          productId: row.product_id,
                                          productName: row.product_name,
                                          adjustedQuantity: row.effective_demand,
                                          reason: row.adjustment_reason ?? "",
                                        })
                                      }
                                      className="cursor-pointer"
                                    >
                                      <SlidersHorizontal className="h-3.5 w-3.5" />
                                      Adjust
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onSelect={() => {
                                        setNewPoProductId(row.product_id);
                                        setNewPoOpen(true);
                                      }}
                                      className="cursor-pointer text-primary focus:text-primary"
                                    >
                                      <Sprout className="h-3.5 w-3.5" />
                                      Procure
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {!demandQuery.isLoading && filteredItems.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-12 text-center">
                          <p className="text-sm font-medium text-foreground">
                            No procurement demand found
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            No confirmed customer order demand for {targetDate}.
                          </p>
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              {filteredItems.length > 0 ? (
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
            </CardContent>
              </>
            ) : (
              <>
                <div className="flex min-h-[62px] flex-wrap items-center gap-3 border-b border-border bg-card px-5 py-3">
                  <SearchInput
                    value={poSearch}
                    onChange={setPoSearch}
                    placeholder="Search PO #, farmer name, mobile..."
                    className="min-w-[200px] flex-1"
                  />
                  <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1">
                    {poStatusTabs.map((tab) => {
                      const active = poStatusFilter === tab.key;
                      return (
                        <button
                          key={tab.key || "all"}
                          type="button"
                          onClick={() => setPoStatusFilter(tab.key)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all",
                            active
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <Select
                    value={poResponseFilter || "all"}
                    onValueChange={(val) => setPoResponseFilter(val === "all" ? "" : val)}
                  >
                    <SelectTrigger className="w-[175px]">
                      <SelectValue placeholder="All Responses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Responses</SelectItem>
                      <SelectItem value="awaiting_response">Awaiting Response</SelectItem>
                      <SelectItem value="accepted">Accepted</SelectItem>
                      <SelectItem value="partially_accepted">Partially Accepted</SelectItem>
                      <SelectItem value="rejected">Rejected</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    type="date"
                    value={poDateFilter}
                    onChange={(e) => setPoDateFilter(e.target.value)}
                    className="h-9 sm:w-40"
                  />
                  {hasPoFilters ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setPoSearch("");
                        setPoStatusFilter("");
                        setPoResponseFilter("");
                        setPoDateFilter("");
                      }}
                    >
                      Clear
                    </Button>
                  ) : null}
                </div>

                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="whitespace-nowrap px-5 py-3">PO #</th>
                          <th className="whitespace-nowrap px-4 py-3">Farmer</th>
                          <th className="whitespace-nowrap px-4 py-3">Demand Date</th>
                          <th className="whitespace-nowrap px-4 py-3">Collection</th>
                          <th className="whitespace-nowrap px-4 py-3">Total</th>
                          <th className="whitespace-nowrap px-4 py-3">Status</th>
                          <th className="whitespace-nowrap px-4 py-3">Farmer Response</th>
                          <th className="whitespace-nowrap px-4 py-3 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {pos.map((po) => (
                          <tr key={po.id} className="transition-colors hover:bg-muted/30">
                            <td className="whitespace-nowrap px-5 py-3 font-medium tabular-nums">
                              <button
                                type="button"
                                onClick={() => setViewingPoId(po.id)}
                                className="text-primary hover:underline"
                              >
                                {po.po_number}
                              </button>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-foreground">{po.farmer_name}</div>
                              <div className="text-xs text-muted-foreground">{po.farmer_code}</div>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-muted-foreground">
                              {po.demand_date}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-muted-foreground">
                              {po.expected_collection_date}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-foreground">
                              {formatInr(po.total_amount)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <StatusBadge variant={poVariant(po.status)}>
                                {formatStatusLabel(po.status)}
                              </StatusBadge>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <StatusBadge variant="neutral">
                                {formatStatusLabel(po.farmer_response)}
                              </StatusBadge>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-center">
                              <div className="flex justify-center">
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 rounded-lg"
                                      aria-label={`Actions for ${po.po_number}`}
                                    >
                                      <MoreVertical className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-52">
                                    <DropdownMenuItem
                                      onSelect={() => setViewingPoId(po.id)}
                                      className="cursor-pointer"
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                      View
                                    </DropdownMenuItem>
                                    {canManage && po.status === "draft" ? (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          disabled={poTransitionMutation.isPending}
                                          onSelect={() =>
                                            poTransitionMutation.mutate({
                                              id: po.id,
                                              to_status: "awaiting_confirmation",
                                            })
                                          }
                                          className="cursor-pointer text-primary focus:text-primary"
                                        >
                                          <Send className="h-3.5 w-3.5" />
                                          Send for Confirmation
                                        </DropdownMenuItem>
                                      </>
                                    ) : null}
                                    {canManage &&
                                    (po.status === "confirmed" ||
                                      po.status === "partially_confirmed") ? (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          disabled={poTransitionMutation.isPending}
                                          onSelect={() =>
                                            poTransitionMutation.mutate({
                                              id: po.id,
                                              to_status: "ready_for_collection",
                                            })
                                          }
                                          className="cursor-pointer text-primary focus:text-primary"
                                        >
                                          <Truck className="h-3.5 w-3.5" />
                                          Mark Ready for Collection
                                        </DropdownMenuItem>
                                      </>
                                    ) : null}
                                    {canManage && po.status === "ready_for_collection" ? (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          disabled={poTransitionMutation.isPending}
                                          onSelect={() =>
                                            poTransitionMutation.mutate({
                                              id: po.id,
                                              to_status: "received",
                                            })
                                          }
                                          className="cursor-pointer text-primary focus:text-primary"
                                        >
                                          <CheckCircle2 className="h-3.5 w-3.5" />
                                          Mark Received
                                        </DropdownMenuItem>
                                      </>
                                    ) : null}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {!posQuery.isLoading && pos.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-5 py-12 text-center">
                              <p className="text-sm font-medium text-foreground">
                                No purchase orders found
                              </p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                Create a farmer purchase order using New Purchase Order above.
                              </p>
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                  {poMeta ? (
                    <Pagination
                      className="border-t border-border"
                      page={poMeta.page}
                      totalPages={poMeta.total_pages}
                      totalItems={poMeta.total_items}
                      pageSize={poPageSize}
                      onPageChange={setPoPage}
                      onPageSizeChange={(nextSize) => {
                        setPoPageSize(nextSize);
                        setPoPage(1);
                      }}
                    />
                  ) : null}
                </CardContent>
              </>
            )}
          </Card>
        </div>
        <NewPurchaseOrderDialog
          open={newPoOpen}
          onOpenChange={setNewPoOpen}
          initialDate={targetDate}
          initialProductId={newPoProductId}
        />
        <PurchaseOrderDetailDialog
          purchaseOrderId={viewingPoId}
          open={Boolean(viewingPoId)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setViewingPoId(null);
          }}
        />
      </AppShell>
    </RouteGuard>
  );
}
