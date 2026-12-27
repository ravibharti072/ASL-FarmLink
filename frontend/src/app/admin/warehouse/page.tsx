"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  Download,
  PackagePlus,
  Plus,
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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { apiClient } from "@/services/api-client";

const RECORD_MOVEMENT_FORM_ID = "record-stock-movement-form";
type SectionTab = "inventory" | "movements";
type StockStatusTab = "all" | "healthy" | "low_stock";

interface WarehouseSummary {
  total_skus: number;
  total_units_on_hand: string;
  low_stock_count: number;
  wastage_today_units: string;
}

interface InventoryItem {
  id: string;
  product_id: string;
  product_name: string;
  product_code: string;
  unit: string;
  quantity_on_hand: string;
  reserved_quantity: string;
  available_quantity: string;
  reorder_level: string;
  quality_grade: string;
  warehouse_location: string | null;
  is_low_stock: boolean;
}

interface StockMovement {
  id: string;
  product_name: string;
  movement_type: string;
  quantity: string;
  unit: string;
  reason: string | null;
  created_at: string;
}

interface ProductOption {
  id: string;
  name: string;
  product_code: string;
  base_unit: string;
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function formatMovementLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function movementBadgeVariant(
  type: string,
): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (type === "intake" || type === "adjustment_in") return "success";
  if (type === "wastage" || type === "qc_reject") return "destructive";
  if (type === "dispatch" || type === "adjustment_out") return "warning";
  return "default";
}

function WarehouseContent() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("inventory.manage");

  const [sectionTab, setSectionTab] = React.useState<SectionTab>("inventory");
  const [statusTab, setStatusTab] = React.useState<StockStatusTab>("all");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [movementFilter, setMovementFilter] = React.useState("");

  const [productId, setProductId] = React.useState("");
  const [unit, setUnit] = React.useState("kg");
  const [movementType, setMovementType] = React.useState("intake");
  const [quantity, setQuantity] = React.useState("");
  const [reorderLevel, setReorderLevel] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);

  const resetForm = () => {
    setProductId("");
    setUnit("kg");
    setMovementType("intake");
    setQuantity("");
    setReorderLevel("");
    setLocation("");
    setReason("");
    setFormError(null);
  };

  const summaryQ = useQuery({
    queryKey: ["warehouse", "summary"],
    queryFn: () => apiClient.get<WarehouseSummary>("/warehouse/summary"),
  });

  const inventoryQ = useQuery({
    queryKey: ["warehouse", "inventory"],
    queryFn: () => apiClient.get<InventoryItem[]>("/warehouse/inventory"),
  });

  const movementsQ = useQuery({
    queryKey: ["warehouse", "movements"],
    queryFn: () => apiClient.get<StockMovement[]>("/warehouse/movements"),
  });

  const productsQ = useQuery({
    queryKey: ["products", "options"],
    queryFn: () => apiClient.get<{ data: ProductOption[] }>("/products?page_size=100"),
  });

  const moveMut = useMutation({
    mutationFn: () =>
      apiClient.post("/warehouse/movements", {
        product_id: productId,
        unit,
        movement_type: movementType,
        quantity,
        reorder_level: reorderLevel || undefined,
        warehouse_location: location || undefined,
        reason: reason || undefined,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["warehouse"] });
      notify({
        variant: "success",
        title: "Stock movement recorded",
        description: `${formatMovementLabel(movementType)} of ${quantity} ${unit} saved.`,
      });
      resetForm();
      setCreateOpen(false);
    },
    onError: (err: Error) => {
      setFormError(err.message);
      notify({
        variant: "destructive",
        title: "Failed to record stock movement",
        description: err.message,
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId || !quantity) {
      setFormError("Select a product and enter a quantity.");
      return;
    }
    setFormError(null);
    moveMut.mutate();
  };

  const inventoryItems = React.useMemo(() => inventoryQ.data ?? [], [inventoryQ.data]);
  const movementItems = React.useMemo(() => movementsQ.data ?? [], [movementsQ.data]);
  const normalizedSearch = search.trim().toLowerCase();

  const lowStockCount = React.useMemo(
    () => inventoryItems.filter((item) => item.is_low_stock).length,
    [inventoryItems],
  );
  const healthyCount = Math.max(0, inventoryItems.length - lowStockCount);

  const movementIntakeCount = React.useMemo(
    () =>
      movementItems.filter(
        (m) => m.movement_type === "intake" || m.movement_type === "adjustment_in",
      ).length,
    [movementItems],
  );
  const movementDispatchCount = React.useMemo(
    () =>
      movementItems.filter(
        (m) => m.movement_type === "dispatch" || m.movement_type === "adjustment_out",
      ).length,
    [movementItems],
  );
  const movementLossCount = React.useMemo(
    () =>
      movementItems.filter(
        (m) => m.movement_type === "wastage" || m.movement_type === "qc_reject",
      ).length,
    [movementItems],
  );

  const filteredInventory = React.useMemo(
    () =>
      inventoryItems
        .filter((item) => {
          if (statusTab === "low_stock" && !item.is_low_stock) return false;
          if (statusTab === "healthy" && item.is_low_stock) return false;
          if (!normalizedSearch) return true;
          return (
            item.product_name.toLowerCase().includes(normalizedSearch) ||
            item.product_code.toLowerCase().includes(normalizedSearch) ||
            (item.warehouse_location ?? "").toLowerCase().includes(normalizedSearch)
          );
        })
        .sort((a, b) => a.product_code.localeCompare(b.product_code)),
    [inventoryItems, statusTab, normalizedSearch],
  );

  const filteredMovements = React.useMemo(
    () =>
      movementItems.filter((m) => {
        if (movementFilter && m.movement_type !== movementFilter) return false;
        if (!normalizedSearch) return true;
        return (
          m.product_name.toLowerCase().includes(normalizedSearch) ||
          m.movement_type.replaceAll("_", " ").toLowerCase().includes(normalizedSearch) ||
          (m.reason ?? "").toLowerCase().includes(normalizedSearch)
        );
      }),
    [movementItems, movementFilter, normalizedSearch],
  );

  const [invPage, setInvPage] = React.useState(1);
  const [invPageSize, setInvPageSize] = React.useState(10);
  const [movPage, setMovPage] = React.useState(1);
  const [movPageSize, setMovPageSize] = React.useState(10);

  React.useEffect(() => {
    setInvPage(1);
  }, [normalizedSearch, statusTab]);

  React.useEffect(() => {
    setMovPage(1);
  }, [normalizedSearch, movementFilter]);

  const inventoryPagination = React.useMemo(
    () => paginateRows(filteredInventory, invPage, invPageSize),
    [filteredInventory, invPage, invPageSize],
  );

  const movementPagination = React.useMemo(
    () => paginateRows(filteredMovements, movPage, movPageSize),
    [filteredMovements, movPage, movPageSize],
  );

  const stockTabs: { key: StockStatusTab; label: string; count: number }[] = [
    { key: "all", label: "All", count: inventoryItems.length },
    { key: "healthy", label: "Healthy", count: healthyCount },
    { key: "low_stock", label: "Low Stock", count: lowStockCount },
  ];

  const hasFilters = Boolean(
    normalizedSearch ||
      (sectionTab === "inventory" && statusTab !== "all") ||
      (sectionTab === "movements" && movementFilter),
  );

  const handleExportCsv = () => {
    if (sectionTab === "inventory") {
      const header =
        "product_code,product_name,unit,quantity_on_hand,available_quantity,reorder_level,quality_grade,warehouse_location,status";
      const rows = filteredInventory.map((r) =>
        [
          csvCell(r.product_code),
          csvCell(r.product_name),
          csvCell(r.unit),
          csvCell(r.quantity_on_hand),
          csvCell(r.available_quantity),
          csvCell(r.reorder_level),
          csvCell(r.quality_grade),
          csvCell(r.warehouse_location ?? ""),
          csvCell(r.is_low_stock ? "Low Stock" : "Healthy"),
        ].join(","),
      );
      const blob = new Blob([[header, ...rows].join("\n")], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `warehouse-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const header = "product_name,movement_type,quantity,unit,reason,created_at";
    const rows = filteredMovements.map((m) =>
      [
        csvCell(m.product_name),
        csvCell(m.movement_type),
        csvCell(m.quantity),
        csvCell(m.unit),
        csvCell(m.reason ?? ""),
        csvCell(m.created_at),
      ].join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `warehouse-movements-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Flat title row matching Procurement / Pricing / Orders / Farmers */}
        <div className="flex min-h-[38px] flex-wrap items-center justify-between gap-3">
          <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
            Warehouse
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={
                sectionTab === "inventory"
                  ? filteredInventory.length === 0
                  : filteredMovements.length === 0
              }
              onClick={handleExportCsv}
            >
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            {canManage ? (
              <Button type="button" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Record Stock Movement
              </Button>
            ) : null}
          </div>
        </div>

        {sectionTab === "inventory" ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Active SKUs"
              value={summaryQ.data?.total_skus ?? 0}
              icon={Boxes}
              variant="hero"
            />
            <KpiCard
              label="Units On Hand"
              value={summaryQ.data?.total_units_on_hand ?? "0.000"}
              icon={PackagePlus}
              theme="green"
            />
            <KpiCard
              label="Low Stock Alerts"
              value={summaryQ.data?.low_stock_count ?? 0}
              icon={AlertTriangle}
              theme="red"
              valueClassName={
                (summaryQ.data?.low_stock_count ?? 0) > 0 ? "text-destructive" : undefined
              }
            />
            <KpiCard
              label="Wastage Today"
              value={summaryQ.data?.wastage_today_units ?? "0.000"}
              icon={ArrowDownUp}
              theme="amber"
            />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Movements"
              value={movementItems.length}
              icon={ArrowDownUp}
              variant="hero"
            />
            <KpiCard
              label="Intake / Added"
              value={movementIntakeCount}
              icon={PackagePlus}
              theme="green"
            />
            <KpiCard
              label="Dispatch / Out"
              value={movementDispatchCount}
              icon={Boxes}
              theme="amber"
            />
            <KpiCard
              label="Wastage & Rejects"
              value={movementLossCount}
              icon={AlertTriangle}
              theme="red"
              valueClassName={movementLossCount > 0 ? "text-destructive" : undefined}
            />
          </div>
        )}

        <Dialog
          open={createOpen}
          onOpenChange={(nextOpen) => {
            if (!moveMut.isPending) {
              setCreateOpen(nextOpen);
              if (!nextOpen) resetForm();
            }
          }}
        >
          <DialogContent
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="max-w-lg gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
          >
            <DialogHeader className="border-b border-border px-6 py-4 pr-12">
              <DialogTitle className="text-[17px] font-extrabold text-foreground">
                Record Stock Movement
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Log farm intake, adjustments, dispatch deductions, wastage, or QC rejects.
              </DialogDescription>
            </DialogHeader>

            <div className="max-h-[68vh] overflow-y-auto px-6 py-5">
              <form id={RECORD_MOVEMENT_FORM_ID} onSubmit={handleSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs font-semibold text-foreground">
                      Product <span className="text-destructive">*</span>
                    </label>
                    <Select
                      value={productId || "__none__"}
                      onValueChange={(val) => {
                        const id = val === "__none__" ? "" : val;
                        setProductId(id);
                        const found = productsQ.data?.data?.find((p) => p.id === id);
                        if (found) setUnit(found.base_unit);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select Product" />
                      </SelectTrigger>
                      <SelectContent className="max-h-64">
                        <SelectItem value="__none__">Select Product</SelectItem>
                        {(productsQ.data?.data ?? []).map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} ({p.product_code})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs font-semibold text-foreground">
                      Movement Type <span className="text-destructive">*</span>
                    </label>
                    <Select value={movementType} onValueChange={setMovementType}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="intake">Intake (Add Stock)</SelectItem>
                        <SelectItem value="adjustment_in">Adjustment In</SelectItem>
                        <SelectItem value="dispatch">Dispatch (Deduct)</SelectItem>
                        <SelectItem value="wastage">Wastage</SelectItem>
                        <SelectItem value="qc_reject">QC Reject</SelectItem>
                        <SelectItem value="adjustment_out">Adjustment Out</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">
                      Quantity <span className="text-destructive">*</span>
                    </label>
                    <Input
                      type="number"
                      step="0.001"
                      placeholder="e.g. 25.000"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="tabular-nums"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Unit</label>
                    <Input
                      placeholder="e.g. kg, crate"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">
                      Reorder Level (Optional)
                    </label>
                    <Input
                      type="number"
                      step="0.001"
                      placeholder="e.g. 10.000"
                      value={reorderLevel}
                      onChange={(e) => setReorderLevel(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Location</label>
                    <Input
                      placeholder="e.g. Cold Room 1"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs font-semibold text-foreground">Reason / Note</label>
                    <Input
                      placeholder="Optional details about this stock movement"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </div>
                </div>

                {formError ? (
                  <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {formError}
                  </p>
                ) : null}
              </form>
            </div>

            <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCreateOpen(false);
                  resetForm();
                }}
                disabled={moveMut.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" form={RECORD_MOVEMENT_FORM_ID} disabled={moveMut.isPending}>
                {moveMut.isPending ? "Saving..." : "Record Movement"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Unified directory card matching Procurement */}
        <Card className="overflow-hidden rounded-2xl shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5">
              {sectionTab === "inventory" ? (
                <Boxes className="h-5 w-5 shrink-0 text-primary" />
              ) : (
                <ArrowDownUp className="h-5 w-5 shrink-0 text-primary" />
              )}
              <h2 className="text-lg font-bold leading-tight text-foreground">
                {sectionTab === "inventory" ? "Inventory Directory" : "Stock Movements"}
              </h2>
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl bg-muted p-1">
              <button
                type="button"
                onClick={() => setSectionTab("inventory")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                  sectionTab === "inventory"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Boxes className="h-3.5 w-3.5" />
                <span>Current Inventory</span>
              </button>
              <button
                type="button"
                onClick={() => setSectionTab("movements")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                  sectionTab === "movements"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <ArrowDownUp className="h-3.5 w-3.5" />
                <span>Recent Movements</span>
              </button>
            </div>
          </div>

          {sectionTab === "inventory" ? (
            <>
              <div className="flex min-h-[62px] flex-wrap items-center gap-3 border-b border-border bg-card px-5 py-3">
                <SearchInput
                  value={search}
                  onChange={setSearch}
                  placeholder="Search product name, code, or location..."
                  className="min-w-[220px] flex-1"
                />
                <div className="inline-flex items-center gap-1 rounded-xl bg-muted p-1">
                  {stockTabs.map((tab) => {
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
                {hasFilters ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearch("");
                      setStatusTab("all");
                    }}
                  >
                    Clear
                  </Button>
                ) : null}
              </div>

              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] table-fixed border-collapse text-left text-[13px]">
                    <thead className="border-b bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="w-[12%] whitespace-nowrap px-4 py-3">Product ID</th>
                        <th className="w-[21%] whitespace-nowrap px-4 py-3">Product</th>
                        <th className="w-[13%] whitespace-nowrap px-3 py-3">On Hand</th>
                        <th className="w-[13%] whitespace-nowrap px-3 py-3">Available</th>
                        <th className="w-[12%] whitespace-nowrap px-3 py-3">Reorder</th>
                        <th className="w-[7%] whitespace-nowrap px-3 py-3">Grade</th>
                        <th className="w-[13%] whitespace-nowrap px-3 py-3">Location</th>
                        <th className="w-[9%] whitespace-nowrap px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {inventoryPagination.items.map((item) => (
                        <tr key={item.id} className="transition-colors hover:bg-muted/30">
                          <td className="whitespace-nowrap px-4 py-3 align-middle font-medium tabular-nums text-foreground">
                            {item.product_code}
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="truncate font-medium text-foreground">
                              {item.product_name}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-middle font-medium tabular-nums text-foreground">
                            {item.quantity_on_hand} {item.unit}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-middle tabular-nums text-muted-foreground">
                            {item.available_quantity} {item.unit}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-middle tabular-nums text-muted-foreground">
                            {item.reorder_level} {item.unit}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-middle text-foreground">
                            {item.quality_grade}
                          </td>
                          <td className="truncate px-3 py-3 align-middle text-muted-foreground">
                            {item.warehouse_location ?? "—"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle">
                            {item.is_low_stock ? (
                              <StatusBadge variant="destructive">Low Stock</StatusBadge>
                            ) : (
                              <StatusBadge variant="success">Healthy</StatusBadge>
                            )}
                          </td>
                        </tr>
                      ))}
                      {!inventoryQ.isLoading && filteredInventory.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-12 text-center">
                            <p className="text-sm font-medium text-foreground">
                              {hasFilters
                                ? "No inventory items match your filters"
                                : "No inventory balances yet"}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {hasFilters
                                ? "Try clearing your search or status filter."
                                : "Click Record Stock Movement above to add your first stock intake."}
                            </p>
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
                {filteredInventory.length > 0 ? (
                  <Pagination
                    className="border-t border-border"
                    page={inventoryPagination.page}
                    totalPages={inventoryPagination.totalPages}
                    totalItems={inventoryPagination.totalItems}
                    pageSize={invPageSize}
                    onPageChange={setInvPage}
                    onPageSizeChange={(nextSize) => {
                      setInvPageSize(nextSize);
                      setInvPage(1);
                    }}
                  />
                ) : null}
              </CardContent>
            </>
          ) : (
            <>
              <div className="flex min-h-[62px] flex-wrap items-center gap-3 border-b border-border bg-card px-5 py-3">
                <SearchInput
                  value={search}
                  onChange={setSearch}
                  placeholder="Search product, movement type, or reason..."
                  className="min-w-[200px] flex-1"
                />
                <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1">
                  {[
                    { key: "", label: "All" },
                    { key: "intake", label: "Intake" },
                    { key: "dispatch", label: "Dispatch" },
                    { key: "wastage", label: "Wastage" },
                  ].map((tab) => {
                    const active = movementFilter === tab.key;
                    return (
                      <button
                        key={tab.key || "all"}
                        type="button"
                        onClick={() => setMovementFilter(tab.key)}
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
                  value={movementFilter || "all"}
                  onValueChange={(val) => setMovementFilter(val === "all" ? "" : val)}
                >
                  <SelectTrigger className="w-[165px]">
                    <SelectValue placeholder="All Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="intake">Intake</SelectItem>
                    <SelectItem value="adjustment_in">Adjustment In</SelectItem>
                    <SelectItem value="dispatch">Dispatch</SelectItem>
                    <SelectItem value="wastage">Wastage</SelectItem>
                    <SelectItem value="qc_reject">QC Reject</SelectItem>
                    <SelectItem value="adjustment_out">Adjustment Out</SelectItem>
                  </SelectContent>
                </Select>
                {hasFilters ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearch("");
                      setMovementFilter("");
                    }}
                  >
                    Clear
                  </Button>
                ) : null}
              </div>

              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] table-fixed border-collapse text-left text-[13px]">
                    <thead className="border-b bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="w-[22%] whitespace-nowrap px-5 py-3">Product</th>
                        <th className="w-[14%] whitespace-nowrap px-4 py-3">Type</th>
                        <th className="w-[15%] whitespace-nowrap px-4 py-3">Quantity</th>
                        <th className="w-[29%] whitespace-nowrap px-4 py-3">Reason</th>
                        <th className="w-[20%] whitespace-nowrap px-5 py-3 text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {movementPagination.items.map((m) => (
                        <tr key={m.id} className="transition-colors hover:bg-muted/30">
                          <td className="truncate px-5 py-3 align-middle font-medium text-foreground">
                            {m.product_name}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle">
                            <StatusBadge variant={movementBadgeVariant(m.movement_type)}>
                              {formatMovementLabel(m.movement_type)}
                            </StatusBadge>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle font-medium tabular-nums text-foreground">
                            {m.quantity} {m.unit}
                          </td>
                          <td className="truncate px-4 py-3 align-middle text-muted-foreground">
                            {m.reason ?? "—"}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-right align-middle text-xs tabular-nums text-muted-foreground">
                            {new Date(m.created_at).toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                            })}
                          </td>
                        </tr>
                      ))}
                      {!movementsQ.isLoading && filteredMovements.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-12 text-center">
                            <p className="text-sm font-medium text-foreground">
                              {hasFilters
                                ? "No stock movements match your filters"
                                : "No stock movements recorded yet"}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {hasFilters
                                ? "Try clearing your search or movement type filter."
                                : "Click Record Stock Movement above to log one."}
                            </p>
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
                {filteredMovements.length > 0 ? (
                  <Pagination
                    className="border-t border-border"
                    page={movementPagination.page}
                    totalPages={movementPagination.totalPages}
                    totalItems={movementPagination.totalItems}
                    pageSize={movPageSize}
                    onPageChange={setMovPage}
                    onPageSizeChange={(nextSize) => {
                      setMovPageSize(nextSize);
                      setMovPage(1);
                    }}
                  />
                ) : null}
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </AppShell>
  );
}

export default function WarehousePage() {
  return (
    <RouteGuard requiredPermissions={["inventory.read"]}>
      <WarehouseContent />
    </RouteGuard>
  );
}
