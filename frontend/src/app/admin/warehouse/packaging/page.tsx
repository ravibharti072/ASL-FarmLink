"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  Download,
  Package,
  Plus,
  Sprout,
  Users,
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
import { cn, formatBusinessDateTime } from "@/lib/utils";
import { apiClient } from "@/services/api-client";
import { packagingService } from "@/services/packaging.service";
import type {
  HolderType,
  PackagingMaterialType,
  PackagingMovementType,
  PackagingUnit,
} from "@/types/packaging";

type SectionTab = "materials" | "balances" | "movements";
type HolderFilter = "all" | "farmer" | "customer" | "driver";

interface SimpleFarmer {
  id: string;
  farmer_code: string;
  full_name: string;
}

interface SimpleCustomer {
  id: string;
  customer_code: string;
  business_name: string;
}

interface SimpleDriver {
  id: string;
  full_name: string;
  mobile: string | null;
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function formatLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function movementBadgeVariant(
  type: string,
): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (type === "purchase_in" || type === "return" || type === "adjustment_in") {
    return "success";
  }
  if (type === "damaged" || type === "lost") {
    return "destructive";
  }
  if (type === "issue" || type === "consume" || type === "adjustment_out") {
    return "warning";
  }
  return "default";
}

function PackagingContent() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("inventory.manage");
  const canAdjust = hasPermission("inventory.adjust");

  const [sectionTab, setSectionTab] = React.useState<SectionTab>("materials");
  const [holderFilter, setHolderFilter] = React.useState<HolderFilter>("all");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const pageSize = 15;

  const [materialOpen, setMaterialOpen] = React.useState(false);
  const [movementOpen, setMovementOpen] = React.useState(false);

  // Material form state
  const [matName, setMatName] = React.useState("");
  const [matHindi, setMatHindi] = React.useState("");
  const [matType, setMatType] = React.useState<PackagingMaterialType>("returnable");
  const [matUnit, setMatUnit] = React.useState<PackagingUnit>("piece");
  const [matReorder, setMatReorder] = React.useState("0");
  const [matCost, setMatCost] = React.useState("0.00");
  const [matCapacity, setMatCapacity] = React.useState("");
  const [matCapacityUnit, setMatCapacityUnit] = React.useState("kg");
  const [matNotes, setMatNotes] = React.useState("");
  const [matError, setMatError] = React.useState<string | null>(null);

  // Movement form state
  const [movMaterialId, setMovMaterialId] = React.useState("");
  const [movType, setMovType] = React.useState<PackagingMovementType>("purchase_in");
  const [movQty, setMovQty] = React.useState("");
  const [movHolderType, setMovHolderType] = React.useState<HolderType>("farmer");
  const [movHolderId, setMovHolderId] = React.useState("");
  const [movRefType, setMovRefType] = React.useState("");
  const [movRefId, setMovRefId] = React.useState("");
  const [movReason, setMovReason] = React.useState("");
  const [movError, setMovError] = React.useState<string | null>(null);

  const summaryQ = useQuery({
    queryKey: ["packaging", "summary"],
    queryFn: packagingService.getSummary,
  });

  const materialsQ = useQuery({
    queryKey: ["packaging", "materials"],
    queryFn: () => packagingService.listMaterials(false),
  });

  const balancesQ = useQuery({
    queryKey: ["packaging", "balances"],
    queryFn: () => packagingService.listBalances(),
  });

  const movementsQ = useQuery({
    queryKey: ["packaging", "movements"],
    queryFn: () => packagingService.listMovements({ limit: 200 }),
  });

  const farmersQ = useQuery({
    queryKey: ["farmers", "packaging-options"],
    queryFn: () => apiClient.get<{ data: SimpleFarmer[] }>("/farmers?page_size=100"),
    enabled: movementOpen && movHolderType === "farmer",
  });

  const customersQ = useQuery({
    queryKey: ["customers", "packaging-options"],
    queryFn: () => apiClient.get<{ data: SimpleCustomer[] }>("/customers?page_size=100"),
    enabled: movementOpen && movHolderType === "customer",
  });

  const driversQ = useQuery({
    queryKey: ["dispatch", "drivers", "packaging-options"],
    queryFn: () => apiClient.get<SimpleDriver[]>("/dispatch/drivers"),
    enabled: movementOpen && movHolderType === "driver",
  });

  const needsHolder =
    movType === "issue" ||
    movType === "return" ||
    movType === "consume" ||
    movType === "damaged" ||
    movType === "lost";

  const allowWarehouseHolder =
    movType === "consume" || movType === "damaged" || movType === "lost";

  const resetMaterialForm = () => {
    setMatName("");
    setMatHindi("");
    setMatType("returnable");
    setMatUnit("piece");
    setMatReorder("0");
    setMatCost("0.00");
    setMatCapacity("");
    setMatCapacityUnit("kg");
    setMatNotes("");
    setMatError(null);
  };

  const resetMovementForm = () => {
    setMovMaterialId("");
    setMovType("purchase_in");
    setMovQty("");
    setMovHolderType("farmer");
    setMovHolderId("");
    setMovRefType("");
    setMovRefId("");
    setMovReason("");
    setMovError(null);
  };

  const createMaterialMut = useMutation({
    mutationFn: () =>
      packagingService.createMaterial({
        name: matName.trim(),
        hindi_name: matHindi.trim(),
        material_type: matType,
        unit: matUnit,
        reorder_level: matReorder.trim() || "0",
        unit_cost: matCost.trim() || "0.00",
        default_capacity_qty: matCapacity.trim() ? matCapacity.trim() : null,
        capacity_unit: matCapacity.trim() ? matCapacityUnit.trim() || "kg" : null,
        notes: matNotes.trim() || null,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["packaging"] });
      setMaterialOpen(false);
      resetMaterialForm();
      notify({ title: "Packaging material created", variant: "success" });
    },
    onError: (err: Error) => {
      setMatError(err.message);
      notify({
        title: "Failed to create material",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const recordMovementMut = useMutation({
    mutationFn: () =>
      packagingService.recordMovement({
        material_id: movMaterialId,
        movement_type: movType,
        quantity: movQty.trim(),
        holder_type: needsHolder ? movHolderType : null,
        holder_id:
          needsHolder && movHolderType !== "warehouse" ? movHolderId || null : null,
        reference_type: movRefType.trim() || null,
        reference_id: movRefId.trim() || null,
        reason: movReason.trim() || null,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["packaging"] });
      setMovementOpen(false);
      resetMovementForm();
      notify({ title: "Packaging movement recorded", variant: "success" });
    },
    onError: (err: Error) => {
      setMovError(err.message);
      notify({
        title: "Failed to record movement",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const q = search.trim().toLowerCase();

  const filteredMaterials = React.useMemo(() => {
    const items = materialsQ.data ?? [];
    if (!q) return items;
    return items.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.hindi_name.toLowerCase().includes(q) ||
        m.material_code.toLowerCase().includes(q),
    );
  }, [materialsQ.data, q]);

  const filteredBalances = React.useMemo(() => {
    const items = balancesQ.data ?? [];
    return items.filter((b) => {
      if (holderFilter !== "all" && b.holder_type !== holderFilter) return false;
      if (!q) return true;
      return (
        b.holder_name.toLowerCase().includes(q) ||
        (b.holder_code ?? "").toLowerCase().includes(q) ||
        b.material_name.toLowerCase().includes(q) ||
        b.material_code.toLowerCase().includes(q)
      );
    });
  }, [balancesQ.data, holderFilter, q]);

  const filteredMovements = React.useMemo(() => {
    const items = movementsQ.data ?? [];
    if (!q) return items;
    return items.filter(
      (m) =>
        m.material_name.toLowerCase().includes(q) ||
        m.material_code.toLowerCase().includes(q) ||
        m.from_holder_label.toLowerCase().includes(q) ||
        m.to_holder_label.toLowerCase().includes(q) ||
        (m.reason ?? "").toLowerCase().includes(q),
    );
  }, [movementsQ.data, q]);

  React.useEffect(() => {
    setPage(1);
  }, [sectionTab, holderFilter, search]);

  const pagedMaterials = paginateRows(filteredMaterials, page, pageSize);
  const pagedBalances = paginateRows(filteredBalances, page, pageSize);
  const pagedMovements = paginateRows(filteredMovements, page, pageSize);

  const activePager =
    sectionTab === "materials"
      ? pagedMaterials
      : sectionTab === "balances"
        ? pagedBalances
        : pagedMovements;

  const exportCsv = () => {
    let headers: string[] = [];
    let rows: string[] = [];
    if (sectionTab === "materials") {
      headers = [
        "Code",
        "Name",
        "Hindi Name",
        "Type",
        "Unit",
        "Warehouse Stock",
        "Held Externally",
        "Reorder Level",
        "Unit Cost",
      ];
      rows = filteredMaterials.map((m) =>
        [
          csvCell(m.material_code),
          csvCell(m.name),
          csvCell(m.hindi_name),
          csvCell(m.material_type),
          csvCell(m.unit),
          csvCell(m.stock_on_hand),
          csvCell(m.held_externally_qty),
          csvCell(m.reorder_level),
          csvCell(m.unit_cost),
        ].join(","),
      );
    } else if (sectionTab === "balances") {
      headers = ["Holder Type", "Holder", "Code", "Material", "Material Type", "Qty Held", "Unit"];
      rows = filteredBalances.map((b) =>
        [
          csvCell(b.holder_type),
          csvCell(b.holder_name),
          csvCell(b.holder_code),
          csvCell(b.material_name),
          csvCell(b.material_type),
          csvCell(b.quantity_held),
          csvCell(b.unit),
        ].join(","),
      );
    } else {
      headers = ["Date", "Material", "Movement", "From", "To", "Qty", "Unit", "Reference", "Reason"];
      rows = filteredMovements.map((m) =>
        [
          csvCell(formatBusinessDateTime(m.created_at)),
          csvCell(m.material_name),
          csvCell(m.movement_type),
          csvCell(m.from_holder_label),
          csvCell(m.to_holder_label),
          csvCell(m.quantity),
          csvCell(m.unit),
          csvCell(m.reference_id),
          csvCell(m.reason),
        ].join(","),
      );
    }
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `packaging-${sectionTab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleMaterialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!matName.trim() || !matHindi.trim()) {
      setMatError("Name and Hindi name are required.");
      return;
    }
    setMatError(null);
    createMaterialMut.mutate();
  };

  const handleMovementSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!movMaterialId) {
      setMovError("Select a packaging material.");
      return;
    }
    const qtyNum = Number(movQty);
    if (!movQty.trim() || Number.isNaN(qtyNum) || qtyNum <= 0) {
      setMovError("Enter a quantity greater than 0.");
      return;
    }
    if (needsHolder && movHolderType !== "warehouse" && !movHolderId) {
      setMovError(`Select a ${movHolderType}.`);
      return;
    }
    setMovError(null);
    recordMovementMut.mutate();
  };

  const summary = summaryQ.data;

  return (
    <AppShell>
      {/* Flat title row matching Warehouse / Procurement */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
          Packaging Materials
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={exportCsv}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          {canManage ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  resetMaterialForm();
                  setMaterialOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add Material
              </Button>
              <Button
                type="button"
                onClick={() => {
                  resetMovementForm();
                  setMovementOpen(true);
                }}
              >
                <ArrowDownUp className="h-4 w-4" />
                Record Movement
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="In Warehouse"
          value={summary ? summary.warehouse_total_units : "—"}
          icon={Boxes}
          variant="hero"
        />
        <KpiCard
          label="With Farmers"
          value={summary ? summary.held_by_farmers_units : "—"}
          icon={Sprout}
          theme="green"
        />
        <KpiCard
          label="With Customers"
          value={summary ? summary.held_by_customers_units : "—"}
          icon={Users}
          theme="teal"
        />
        <KpiCard
          label="Low Stock Alerts"
          value={summary ? String(summary.low_stock_count) : "—"}
          icon={AlertTriangle}
          theme="amber"
        />
      </div>

      {/* Unified directory card */}
      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-1 rounded-xl bg-muted/60 p-1">
            {(
              [
                { id: "materials", label: "Materials", icon: Package },
                { id: "balances", label: "Holder Balances", icon: Users },
                { id: "movements", label: "Recent Movements", icon: ArrowDownUp },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = sectionTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSectionTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                    active
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sectionTab === "balances" ? (
              <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-0.5">
                {(["all", "farmer", "customer", "driver"] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHolderFilter(h)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      holderFilter === h
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {h === "all" ? "All" : formatLabel(h)}
                  </button>
                ))}
              </div>
            ) : null}
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={
                sectionTab === "materials"
                  ? "Search material name or code..."
                  : sectionTab === "balances"
                    ? "Search holder or material..."
                    : "Search movements..."
              }
              className="w-64"
            />
          </div>
        </div>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            {sectionTab === "materials" ? (
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3">Code</th>
                    <th className="whitespace-nowrap px-4 py-3">Material</th>
                    <th className="whitespace-nowrap px-4 py-3">Hindi Name</th>
                    <th className="whitespace-nowrap px-4 py-3">Type</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">In Warehouse</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Held Out</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Reorder</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Unit Cost</th>
                    <th className="whitespace-nowrap px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pagedMaterials.items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-10 text-center text-sm text-muted-foreground"
                      >
                        No packaging materials yet. Click <strong>Add Material</strong> to create crates, boxes, pouches, or labels.
                      </td>
                    </tr>
                  ) : (
                    pagedMaterials.items.map((m) => (
                      <tr key={m.id} className="hover:bg-muted/30">
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-muted-foreground">
                          {m.material_code}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 font-medium text-foreground">
                          {m.name}
                          {m.default_capacity_qty ? (
                            <span className="ml-1.5 text-xs text-muted-foreground">
                              ({m.default_capacity_qty} {m.capacity_unit ?? "kg"})
                            </span>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                          {m.hindi_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <StatusBadge variant={m.material_type === "returnable" ? "default" : "neutral"}>
                            {formatLabel(m.material_type)}
                          </StatusBadge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums font-medium">
                          {m.stock_on_hand} {m.unit}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                          {m.held_externally_qty} {m.unit}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                          {m.reorder_level}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                          ₹{m.unit_cost}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          {m.is_low_stock ? (
                            <StatusBadge variant="warning">Low Stock</StatusBadge>
                          ) : (
                            <StatusBadge variant="success">Healthy</StatusBadge>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : sectionTab === "balances" ? (
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3">Holder Type</th>
                    <th className="whitespace-nowrap px-4 py-3">Holder</th>
                    <th className="whitespace-nowrap px-4 py-3">Code</th>
                    <th className="whitespace-nowrap px-4 py-3">Material</th>
                    <th className="whitespace-nowrap px-4 py-3">Type</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Quantity Held</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pagedBalances.items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-sm text-muted-foreground"
                      >
                        No materials currently held outside the warehouse.
                      </td>
                    </tr>
                  ) : (
                    pagedBalances.items.map((b) => (
                      <tr
                        key={`${b.material_id}-${b.holder_type}-${b.holder_id}`}
                        className="hover:bg-muted/30"
                      >
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <StatusBadge variant="neutral">{formatLabel(b.holder_type)}</StatusBadge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 font-medium text-foreground">
                          {b.holder_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-muted-foreground">
                          {b.holder_code ?? "—"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          {b.material_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                          {formatLabel(b.material_type)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums font-semibold">
                          {b.quantity_held} {b.unit}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3">Date</th>
                    <th className="whitespace-nowrap px-4 py-3">Material</th>
                    <th className="whitespace-nowrap px-4 py-3">Movement</th>
                    <th className="whitespace-nowrap px-4 py-3">From</th>
                    <th className="whitespace-nowrap px-4 py-3">To</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Qty</th>
                    <th className="whitespace-nowrap px-4 py-3">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pagedMovements.items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-10 text-center text-sm text-muted-foreground"
                      >
                        No packaging movements recorded yet.
                      </td>
                    </tr>
                  ) : (
                    pagedMovements.items.map((m) => (
                      <tr key={m.id} className="hover:bg-muted/30">
                        <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground tabular-nums">
                          {formatBusinessDateTime(m.created_at)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 font-medium text-foreground">
                          {m.material_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <StatusBadge variant={movementBadgeVariant(m.movement_type)}>
                            {formatLabel(m.movement_type)}
                          </StatusBadge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                          {m.from_holder_label}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                          {m.to_holder_label}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums font-medium">
                          {m.quantity} {m.unit}
                        </td>
                        <td className="max-w-[220px] truncate px-4 py-2.5 text-xs text-muted-foreground">
                          {m.reason ?? m.reference_id ?? "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>

          <div className="border-t border-border bg-muted/40 px-5 py-3">
            <Pagination
              page={activePager.page}
              totalPages={activePager.totalPages}
              pageSize={pageSize}
              totalItems={activePager.totalItems}
              onPageChange={setPage}
            />
          </div>
        </CardContent>
      </Card>

      {/* Add Material Dialog */}
      <Dialog open={materialOpen} onOpenChange={setMaterialOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Add Packaging Material</DialogTitle>
            <DialogDescription>
              Track returnable crates or consumable boxes, pouches, and labels separately from produce.
            </DialogDescription>
          </DialogHeader>
          <form id="add-material-form" onSubmit={handleMaterialSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Material Name *</label>
                <Input
                  placeholder="10kg Plastic Crate"
                  value={matName}
                  onChange={(e) => setMatName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Hindi Name *</label>
                <Input
                  placeholder="10 किलो प्लास्टिक क्रेट"
                  value={matHindi}
                  onChange={(e) => setMatHindi(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Material Type</label>
                <Select
                  value={matType}
                  onValueChange={(v) => setMatType(v as PackagingMaterialType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="returnable">Returnable (Crate / Basket)</SelectItem>
                    <SelectItem value="consumable">Consumable (Box / Pouch / Label)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Unit</label>
                <Select
                  value={matUnit}
                  onValueChange={(v) => setMatUnit(v as PackagingUnit)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="piece">Piece</SelectItem>
                    <SelectItem value="bundle">Bundle</SelectItem>
                    <SelectItem value="roll">Roll</SelectItem>
                    <SelectItem value="kg">Kg</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Reorder Level</label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={matReorder}
                  onChange={(e) => setMatReorder(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Unit Cost (₹)</label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={matCost}
                  onChange={(e) => setMatCost(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Capacity Qty (optional)</label>
                <Input
                  type="number"
                  step="0.001"
                  min="0.001"
                  placeholder="e.g. 10"
                  value={matCapacity}
                  onChange={(e) => setMatCapacity(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Capacity Unit</label>
                <Input
                  placeholder="kg"
                  value={matCapacityUnit}
                  onChange={(e) => setMatCapacityUnit(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Notes</label>
              <Input
                placeholder="Optional specification or color"
                value={matNotes}
                onChange={(e) => setMatNotes(e.target.value)}
              />
            </div>
            {matError ? (
              <p role="alert" className="text-xs text-destructive">
                {matError}
              </p>
            ) : null}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMaterialOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="add-material-form"
              disabled={createMaterialMut.isPending}
            >
              {createMaterialMut.isPending ? "Saving..." : "Save Material"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record Movement Dialog */}
      <Dialog open={movementOpen} onOpenChange={setMovementOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Record Packaging Movement</DialogTitle>
            <DialogDescription>
              Log material purchases, issues to farmers/customers/drivers, returns, consumption, or loss.
            </DialogDescription>
          </DialogHeader>
          <form id="record-pkg-movement-form" onSubmit={handleMovementSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-semibold">Material *</label>
                <Select value={movMaterialId} onValueChange={setMovMaterialId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select packaging material" />
                  </SelectTrigger>
                  <SelectContent>
                    {(materialsQ.data ?? []).map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name} ({m.stock_on_hand} {m.unit} in warehouse)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Movement Type *</label>
                <Select
                  value={movType}
                  onValueChange={(v) => {
                    const next = v as PackagingMovementType;
                    setMovType(next);
                    setMovHolderId("");
                    if (next === "issue" || next === "return") {
                      if (movHolderType === "warehouse") setMovHolderType("farmer");
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="purchase_in">Purchase In (To Warehouse)</SelectItem>
                    <SelectItem value="issue">Issue (Warehouse → Holder)</SelectItem>
                    <SelectItem value="return">Return (Holder → Warehouse)</SelectItem>
                    <SelectItem value="consume">Consume (Used for Packing)</SelectItem>
                    <SelectItem value="damaged">Damaged</SelectItem>
                    <SelectItem value="lost">Lost</SelectItem>
                    {canAdjust ? (
                      <>
                        <SelectItem value="adjustment_in">Adjustment In</SelectItem>
                        <SelectItem value="adjustment_out">Adjustment Out</SelectItem>
                      </>
                    ) : null}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Quantity *</label>
                <Input
                  type="number"
                  step="0.001"
                  min="0.001"
                  placeholder="0"
                  value={movQty}
                  onChange={(e) => setMovQty(e.target.value)}
                />
              </div>

              {needsHolder ? (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Holder Type *</label>
                    <Select
                      value={movHolderType}
                      onValueChange={(v) => {
                        setMovHolderType(v as HolderType);
                        setMovHolderId("");
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {allowWarehouseHolder ? (
                          <SelectItem value="warehouse">Central Warehouse</SelectItem>
                        ) : null}
                        <SelectItem value="farmer">Farmer</SelectItem>
                        <SelectItem value="customer">Customer</SelectItem>
                        <SelectItem value="driver">Driver</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {movHolderType !== "warehouse" ? (
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold">
                        Select {formatLabel(movHolderType)} *
                      </label>
                      <Select value={movHolderId} onValueChange={setMovHolderId}>
                        <SelectTrigger>
                          <SelectValue placeholder={`Choose ${movHolderType}`} />
                        </SelectTrigger>
                        <SelectContent>
                          {movHolderType === "farmer"
                            ? (farmersQ.data?.data ?? []).map((f) => (
                                <SelectItem key={f.id} value={f.id}>
                                  {f.full_name} ({f.farmer_code})
                                </SelectItem>
                              ))
                            : movHolderType === "customer"
                              ? (customersQ.data?.data ?? []).map((c) => (
                                  <SelectItem key={c.id} value={c.id}>
                                    {c.business_name} ({c.customer_code})
                                  </SelectItem>
                                ))
                              : (driversQ.data ?? []).map((d) => (
                                  <SelectItem key={d.id} value={d.id}>
                                    {d.full_name}
                                  </SelectItem>
                                ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                </>
              ) : null}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Reference Type</label>
                <Input
                  placeholder="po / order / route"
                  value={movRefType}
                  onChange={(e) => setMovRefType(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Reference ID</label>
                <Input
                  placeholder="PO-00012"
                  value={movRefId}
                  onChange={(e) => setMovRefId(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Reason / Notes</label>
              <Input
                placeholder="Issued with morning PO pickup"
                value={movReason}
                onChange={(e) => setMovReason(e.target.value)}
              />
            </div>
            {movError ? (
              <p role="alert" className="text-xs text-destructive">
                {movError}
              </p>
            ) : null}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMovementOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="record-pkg-movement-form"
              disabled={recordMovementMut.isPending}
            >
              {recordMovementMut.isPending ? "Recording..." : "Record Movement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

export default function PackagingPage() {
  return (
    <RouteGuard requiredPermissions={["inventory.read"]}>
      <PackagingContent />
    </RouteGuard>
  );
}
