"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Package,
  Plus,
  Send,
  Trash2,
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
import { packagingService } from "@/services/packaging.service";
import { packingService } from "@/services/packing.service";
import type {
  PackingLocationType,
  PackingTask,
  PackingTaskStatus,
} from "@/types/packing";

type StatusTab = "all" | PackingTaskStatus;
type LocationFilter = "all" | PackingLocationType;

interface SimpleFarmer {
  id: string;
  farmer_code: string;
  full_name: string;
}

interface SimpleProduct {
  id: string;
  name: string;
  product_code: string;
  base_unit: string;
}

interface SimpleOrder {
  id: string;
  order_number: string;
}

interface DraftLine {
  product_id: string;
  target_quantity: string;
  pack_count: string;
  weight_per_pack: string;
  packaging_material_id: string;
  expected_material_qty: string;
  pack_label: string;
  instructions: string;
}

const EMPTY_LINE: DraftLine = {
  product_id: "",
  target_quantity: "",
  pack_count: "1",
  weight_per_pack: "",
  packaging_material_id: "",
  expected_material_qty: "",
  pack_label: "",
  instructions: "",
};

function formatLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function statusBadgeVariant(
  status: string,
): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (status === "packed" || status === "dispatched") return "success";
  if (status === "materials_issued" || status === "packing") return "warning";
  if (status === "cancelled") return "destructive";
  return "neutral";
}

function PackingContent() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("inventory.manage");

  const [statusTab, setStatusTab] = React.useState<StatusTab>("all");
  const [locationFilter, setLocationFilter] = React.useState<LocationFilter>("all");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const pageSize = 15;

  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedTask, setSelectedTask] = React.useState<PackingTask | null>(null);

  // Create form state
  const [locationType, setLocationType] = React.useState<PackingLocationType>("farm");
  const [farmerId, setFarmerId] = React.useState("");
  const [orderId, setOrderId] = React.useState("");
  const [scheduledDate, setScheduledDate] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [lines, setLines] = React.useState<DraftLine[]>([{ ...EMPTY_LINE }]);
  const [formError, setFormError] = React.useState<string | null>(null);

  const summaryQ = useQuery({
    queryKey: ["packing", "summary"],
    queryFn: packingService.getSummary,
  });

  const tasksQ = useQuery({
    queryKey: ["packing", "tasks"],
    queryFn: () => packingService.listTasks(),
  });

  const farmersQ = useQuery({
    queryKey: ["farmers", "packing-task-options"],
    queryFn: () => apiClient.get<{ data: SimpleFarmer[] }>("/farmers?page_size=100"),
    enabled: createOpen,
  });

  const productsQ = useQuery({
    queryKey: ["products", "packing-task-options"],
    queryFn: () => apiClient.get<{ data: SimpleProduct[] }>("/products?page_size=100"),
    enabled: createOpen,
  });

  const ordersQ = useQuery({
    queryKey: ["orders", "packing-task-options"],
    queryFn: () => apiClient.get<{ data: SimpleOrder[] }>("/orders?page_size=50"),
    enabled: createOpen,
  });

  const materialsQ = useQuery({
    queryKey: ["packaging", "materials", "active"],
    queryFn: () => packagingService.listMaterials(true),
    enabled: createOpen,
  });

  const openCreateModal = () => {
    setLocationType(summaryQ.data?.default_packing_mode ?? "farm");
    setFarmerId("");
    setOrderId("");
    setScheduledDate("");
    setNotes("");
    setLines([{ ...EMPTY_LINE }]);
    setFormError(null);
    setCreateOpen(true);
  };

  const createMut = useMutation({
    mutationFn: () =>
      packingService.createTask({
        packing_location_type: locationType,
        farmer_id: farmerId || null,
        order_id: orderId || null,
        scheduled_date: scheduledDate || null,
        packing_notes: notes.trim() || null,
        items: lines.map((l) => ({
          product_id: l.product_id,
          packaging_material_id: l.packaging_material_id || null,
          target_quantity: l.target_quantity.trim(),
          pack_count: Math.max(1, Number.parseInt(l.pack_count, 10) || 1),
          weight_per_pack: l.weight_per_pack.trim() || null,
          expected_material_qty: l.expected_material_qty.trim() || null,
          pack_label: l.pack_label.trim() || null,
          instructions: l.instructions.trim() || null,
        })),
      }),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ["packing"] });
      void qc.invalidateQueries({ queryKey: ["packaging"] });
      setCreateOpen(false);
      setSelectedTask(created);
      notify({ title: `Packing task ${created.task_code} created`, variant: "success" });
    },
    onError: (err: Error) => {
      setFormError(err.message);
      notify({
        title: "Failed to create packing task",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const issueMut = useMutation({
    mutationFn: (id: string) => packingService.issueMaterials(id),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: ["packing"] });
      void qc.invalidateQueries({ queryKey: ["packaging"] });
      setSelectedTask(updated);
      notify({ title: "Materials issued", variant: "success" });
    },
    onError: (err: Error) =>
      notify({
        title: "Failed to issue materials",
        description: err.message,
        variant: "destructive",
      }),
  });

  const transitionMut = useMutation({
    mutationFn: ({ id, toStatus }: { id: string; toStatus: PackingTaskStatus }) =>
      packingService.transitionTask(id, { to_status: toStatus }),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: ["packing"] });
      void qc.invalidateQueries({ queryKey: ["packaging"] });
      void qc.invalidateQueries({ queryKey: ["orders"] });
      setSelectedTask(updated);
      notify({
        title: `Task moved to ${formatLabel(updated.status)}`,
        variant: "success",
      });
    },
    onError: (err: Error) =>
      notify({
        title: "Failed to update task",
        description: err.message,
        variant: "destructive",
      }),
  });

  const handleCopyWhatsApp = async (taskId: string, lang: "hi" | "en") => {
    try {
      const res = await packingService.getWhatsAppText(taskId, lang);
      await navigator.clipboard.writeText(res.message);
      notify({
        title: `${lang === "hi" ? "Hindi" : "English"} packing list copied`,
        variant: "success",
      });
    } catch (err) {
      notify({
        title: "Could not copy message",
        description: err instanceof Error ? err.message : "Try again",
        variant: "destructive",
      });
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (locationType === "farm" && !farmerId) {
      setFormError("Select a farmer for farm packing tasks.");
      return;
    }
    const invalidLine = lines.some(
      (l) => !l.product_id || !l.target_quantity.trim() || Number(l.target_quantity) <= 0,
    );
    if (invalidLine) {
      setFormError("Each item needs a product and positive quantity.");
      return;
    }
    setFormError(null);
    createMut.mutate();
  };

  const q = search.trim().toLowerCase();
  const filteredTasks = React.useMemo(() => {
    return (tasksQ.data ?? []).filter((t) => {
      if (statusTab !== "all" && t.status !== statusTab) return false;
      if (locationFilter !== "all" && t.packing_location_type !== locationFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.task_code.toLowerCase().includes(q) ||
        (t.farmer_name ?? "").toLowerCase().includes(q) ||
        (t.order_number ?? "").toLowerCase().includes(q) ||
        t.items.some((i) => i.product_name_snapshot.toLowerCase().includes(q))
      );
    });
  }, [tasksQ.data, statusTab, locationFilter, q]);

  React.useEffect(() => {
    setPage(1);
  }, [statusTab, locationFilter, search]);

  const pager = paginateRows(filteredTasks, page, pageSize);
  const summary = summaryQ.data;

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
            Packing Tasks
          </h1>
          {summary ? (
            <StatusBadge
              variant={
                summary.default_packing_mode === "central_store" ? "default" : "neutral"
              }
            >
              Default: {formatLabel(summary.default_packing_mode)}
            </StatusBadge>
          ) : null}
        </div>
        {canManage ? (
          <Button type="button" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            New Packing Task
          </Button>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Pending"
          value={summary ? String(summary.pending_count) : "—"}
          icon={Clock}
          variant="hero"
        />
        <KpiCard
          label="Materials Issued"
          value={summary ? String(summary.materials_issued_count) : "—"}
          icon={Package}
          theme="amber"
        />
        <KpiCard
          label="Packing Now"
          value={summary ? String(summary.packing_count) : "—"}
          icon={Boxes}
          theme="teal"
        />
        <KpiCard
          label="Packed"
          value={summary ? String(summary.packed_count) : "—"}
          icon={CheckCircle2}
          theme="green"
        />
      </div>

      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-muted/60 p-1">
            {(
              [
                "all",
                "pending",
                "materials_issued",
                "packing",
                "packed",
                "dispatched",
              ] as const
            ).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusTab(tab)}
                className={cn(
                  "rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors",
                  statusTab === tab
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab === "all" ? "All" : formatLabel(tab)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-0.5">
              {(["all", "farm", "central_store"] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setLocationFilter(loc)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    locationFilter === loc
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {loc === "all"
                    ? "All Modes"
                    : loc === "farm"
                      ? "Farm"
                      : "Central Store"}
                </button>
              ))}
            </div>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search task, farmer, order..."
              className="w-60"
            />
          </div>
        </div>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3">Task Code</th>
                  <th className="whitespace-nowrap px-4 py-3">Mode</th>
                  <th className="whitespace-nowrap px-4 py-3">Assignee</th>
                  <th className="whitespace-nowrap px-4 py-3">Order</th>
                  <th className="whitespace-nowrap px-4 py-3">Items</th>
                  <th className="whitespace-nowrap px-4 py-3">Scheduled</th>
                  <th className="whitespace-nowrap px-4 py-3">Status</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pager.items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
                    >
                      No packing tasks yet. Create one to issue materials and send pack instructions.
                    </td>
                  </tr>
                ) : (
                  pager.items.map((t) => (
                    <tr key={t.id} className="hover:bg-muted/30">
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs font-semibold text-foreground">
                        {t.task_code}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <StatusBadge
                          variant={
                            t.packing_location_type === "central_store"
                              ? "default"
                              : "neutral"
                          }
                        >
                          {t.packing_location_type === "farm" ? "Farm" : "Central Store"}
                        </StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-foreground">
                        {t.farmer_name
                          ? `${t.farmer_name} (${t.farmer_code ?? ""})`
                          : "Warehouse Team"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-muted-foreground">
                        {t.order_number ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground">
                        {t.items.length} line(s)
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground tabular-nums">
                        {t.scheduled_date ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <StatusBadge variant={statusBadgeVariant(t.status)}>
                          {formatLabel(t.status)}
                        </StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedTask(t)}
                        >
                          Open
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-border bg-muted/40 px-5 py-3">
            <Pagination
              page={pager.page}
              totalPages={pager.totalPages}
              pageSize={pageSize}
              totalItems={pager.totalItems}
              onPageChange={setPage}
            />
          </div>
        </CardContent>
      </Card>

      {/* Create Packing Task Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[700px]">
          <DialogHeader>
            <DialogTitle>New Packing Task</DialogTitle>
            <DialogDescription>
              Use the same workflow for farm-packed orders today and central-store packing later.
            </DialogDescription>
          </DialogHeader>
          <form id="create-packing-task-form" onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Packing Mode</label>
                <Select
                  value={locationType}
                  onValueChange={(v) => setLocationType(v as PackingLocationType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="farm">Farm (Send materials to farmer)</SelectItem>
                    <SelectItem value="central_store">Central Store (Warehouse team)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {locationType === "farm" ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Farmer *</label>
                  <Select value={farmerId} onValueChange={setFarmerId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choose farmer" />
                    </SelectTrigger>
                    <SelectContent>
                      {(farmersQ.data?.data ?? []).map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.full_name} ({f.farmer_code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Link Customer Order (optional)</label>
                <Select value={orderId} onValueChange={setOrderId}>
                  <SelectTrigger>
                    <SelectValue placeholder="No order linked" />
                  </SelectTrigger>
                  <SelectContent>
                    {(ordersQ.data?.data ?? []).map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.order_number}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Scheduled Date</label>
                <Input
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">Packing Lines *</label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setLines((prev) => [...prev, { ...EMPTY_LINE }])}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Line
                </Button>
              </div>

              {lines.map((line, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-6"
                >
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Product *
                    </label>
                    <Select
                      value={line.product_id}
                      onValueChange={(v) =>
                        setLines((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, product_id: v } : row)),
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Product" />
                      </SelectTrigger>
                      <SelectContent>
                        {(productsQ.data?.data ?? []).map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} ({p.base_unit})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Qty *
                    </label>
                    <Input
                      type="number"
                      step="0.001"
                      min="0.001"
                      value={line.target_quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, target_quantity: e.target.value } : row,
                          ),
                        )
                      }
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Packs
                    </label>
                    <Input
                      type="number"
                      min="1"
                      value={line.pack_count}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, pack_count: e.target.value } : row,
                          ),
                        )
                      }
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Packing Material
                    </label>
                    <Select
                      value={line.packaging_material_id}
                      onValueChange={(v) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, packaging_material_id: v } : row,
                          ),
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Optional material" />
                      </SelectTrigger>
                      <SelectContent>
                        {(materialsQ.data ?? []).map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.name} ({m.stock_on_hand} {m.unit})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Pack Label
                    </label>
                    <Input
                      placeholder="ORD-1042 / Hotel Taj"
                      value={line.pack_label}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, pack_label: e.target.value } : row,
                          ),
                        )
                      }
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Instructions
                    </label>
                    <Input
                      placeholder="Grade A only, sticker on top"
                      value={line.instructions}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, instructions: e.target.value } : row,
                          ),
                        )
                      }
                    />
                  </div>

                  <div className="flex items-end justify-end">
                    {lines.length > 1 ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() =>
                          setLines((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Notes</label>
              <Input
                placeholder="Overall packing or pickup notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {formError ? (
              <p role="alert" className="text-xs text-destructive">
                {formError}
              </p>
            ) : null}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-packing-task-form" disabled={createMut.isPending}>
              {createMut.isPending ? "Creating..." : "Create Packing Task"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Task Details & Actions Dialog */}
      <Dialog
        open={selectedTask !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTask(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[660px]">
          {selectedTask ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span className="font-mono">{selectedTask.task_code}</span>
                  <StatusBadge variant={statusBadgeVariant(selectedTask.status)}>
                    {formatLabel(selectedTask.status)}
                  </StatusBadge>
                  <StatusBadge variant="neutral">
                    {selectedTask.packing_location_type === "farm"
                      ? "Farm Mode"
                      : "Central Store"}
                  </StatusBadge>
                </DialogTitle>
                <DialogDescription>
                  {selectedTask.farmer_name
                    ? `Assigned to ${selectedTask.farmer_name} (${selectedTask.farmer_code ?? ""})`
                    : "Assigned to Central Warehouse Team"}
                  {selectedTask.order_number ? ` • Order ${selectedTask.order_number}` : ""}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopyWhatsApp(selectedTask.id, "hi")}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Hindi List
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopyWhatsApp(selectedTask.id, "en")}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy English List
                  </Button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/40 text-left font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2 text-right">Target</th>
                        <th className="px-3 py-2 text-right">Packs</th>
                        <th className="px-3 py-2">Material</th>
                        <th className="px-3 py-2">Label</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {selectedTask.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-3 py-2">
                            <div className="font-medium text-foreground">
                              {item.product_name_snapshot}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {item.hindi_name_snapshot}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {item.target_quantity} {item.unit}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {item.pack_count}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {item.packaging_material_name
                              ? `${item.expected_material_qty} × ${item.packaging_material_name}`
                              : "—"}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {item.pack_label ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {canManage ? (
                <DialogFooter className="flex flex-wrap gap-2 sm:justify-between">
                  <div>
                    {selectedTask.status !== "packed" &&
                    selectedTask.status !== "dispatched" &&
                    selectedTask.status !== "cancelled" ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="text-destructive"
                        disabled={transitionMut.isPending}
                        onClick={() =>
                          transitionMut.mutate({
                            id: selectedTask.id,
                            toStatus: "cancelled",
                          })
                        }
                      >
                        Cancel Task
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedTask.status === "pending" ? (
                      <Button
                        type="button"
                        disabled={issueMut.isPending}
                        onClick={() => issueMut.mutate(selectedTask.id)}
                      >
                        <Send className="h-4 w-4" />
                        Issue Materials
                      </Button>
                    ) : null}
                    {selectedTask.status === "materials_issued" ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={transitionMut.isPending}
                        onClick={() =>
                          transitionMut.mutate({
                            id: selectedTask.id,
                            toStatus: "packing",
                          })
                        }
                      >
                        Start Packing
                      </Button>
                    ) : null}
                    {selectedTask.status === "materials_issued" ||
                    selectedTask.status === "packing" ? (
                      <Button
                        type="button"
                        disabled={transitionMut.isPending}
                        onClick={() =>
                          transitionMut.mutate({
                            id: selectedTask.id,
                            toStatus: "packed",
                          })
                        }
                      >
                        <ClipboardCheck className="h-4 w-4" />
                        Mark Packed
                      </Button>
                    ) : null}
                    {selectedTask.status === "packed" ? (
                      <Button
                        type="button"
                        disabled={transitionMut.isPending}
                        onClick={() =>
                          transitionMut.mutate({
                            id: selectedTask.id,
                            toStatus: "dispatched",
                          })
                        }
                      >
                        <Truck className="h-4 w-4" />
                        Mark Dispatched
                      </Button>
                    ) : null}
                  </div>
                </DialogFooter>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

export default function PackingTasksPage() {
  return (
    <RouteGuard requiredPermissions={["inventory.read"]}>
      <PackingContent />
    </RouteGuard>
  );
}
