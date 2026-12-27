"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Eye,
  IndianRupee,
  MoreVertical,
  Pencil,
  Plus,
  ShoppingCart,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { KpiCard } from "@/components/shared/kpi-card";
import { Pagination } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { EditOrderDialog } from "@/features/orders/edit-order-dialog";
import { NewOrderDialog } from "@/features/orders/new-order-dialog";
import { OrderDetailDialog } from "@/features/orders/order-detail-dialog";
import { cn } from "@/lib/utils";
import { ordersService } from "@/services/orders.service";

function formatOrderSource(source: string): string {
  switch (source) {
    case "whatsapp":
      return "WhatsApp";
    case "web_portal":
      return "Web Portal";
    case "phone_call":
      return "Phone Call";
    case "manual":
      return "Manual";
    default:
      return source.replace(/_/g, " ");
  }
}

function statusVariant(status: string): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (status === "delivered" || status === "confirmed") return "success";
  if (status === "cancelled") return "destructive";
  if (status === "pending") return "warning";
  return "default";
}

function sumInrAmounts(amounts: string[]): string {
  let totalPaise = BigInt(0);
  for (const raw of amounts) {
    const cleaned = String(raw ?? "0").trim().replace(/,/g, "");
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) continue;
    const negative = cleaned.startsWith("-");
    const abs = negative ? cleaned.slice(1) : cleaned;
    const [whole = "0", frac = ""] = abs.split(".");
    const paise = BigInt(whole) * BigInt(100) + BigInt(frac.padEnd(2, "0").slice(0, 2));
    totalPaise += negative ? -paise : paise;
  }
  const negative = totalPaise < BigInt(0);
  const abs = negative ? -totalPaise : totalPaise;
  const rupees = abs / BigInt(100);
  const paise = String(abs % BigInt(100)).padStart(2, "0");
  return `${negative ? "-" : ""}${rupees.toString()}.${paise}`;
}

export default function AdminOrdersPage() {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const canCreate = hasPermission("orders.create");
  const canUpdate = hasPermission("orders.update");
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState("");
  const [dateFilter, setDateFilter] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [newOrderOpen, setNewOrderOpen] = React.useState(false);
  const [viewingOrderId, setViewingOrderId] = React.useState<string | null>(null);
  const [editingOrderId, setEditingOrderId] = React.useState<string | null>(null);
  const [selectedPendingIds, setSelectedPendingIds] = React.useState<string[]>([]);

  React.useEffect(() => {
    setPage(1);
    setSelectedPendingIds([]);
  }, [search, statusFilter, sourceFilter, dateFilter]);

  const ordersQuery = useQuery({
    queryKey: ["admin-orders", search, statusFilter, sourceFilter, dateFilter, page, pageSize],
    queryFn: () =>
      ordersService.listOrders({
        search: search || undefined,
        status: statusFilter || undefined,
        source: sourceFilter || undefined,
        delivery_date: dateFilter || undefined,
        page,
        page_size: pageSize,
      }),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: string) => ordersService.transitionOrder(id, { to_status: "confirmed" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: (err: Error) =>
      notify({
        title: "Failed to confirm order",
        description: err.message,
        variant: "destructive",
      }),
  });

  const bulkConfirmMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const results = await Promise.allSettled(
        ids.map((id) => ordersService.transitionOrder(id, { to_status: "confirmed" })),
      );
      const succeeded = results.filter((r) => r.status === "fulfilled").length;
      const failed = results.length - succeeded;
      return { succeeded, failed };
    },
    onSuccess: ({ succeeded, failed }) => {
      setSelectedPendingIds([]);
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      notify({
        variant: failed > 0 ? "destructive" : "success",
        title: `Confirmed ${succeeded} order(s)`,
        description:
          failed > 0 ? `${failed} order(s) could not be confirmed.` : "All selected orders confirmed.",
      });
    },
  });

  const orders = React.useMemo(() => ordersQuery.data?.data ?? [], [ordersQuery.data]);
  const pendingOrders = React.useMemo(
    () => orders.filter((o) => o.status === "pending"),
    [orders],
  );
  const allPendingSelected =
    pendingOrders.length > 0 && pendingOrders.every((o) => selectedPendingIds.includes(o.id));
  const totalOrders = ordersQuery.data?.meta?.total_items ?? orders.length;
  const pendingCount = orders.filter((o) => o.status === "pending").length;
  const confirmedCount = orders.filter((o) =>
    ["confirmed", "processing", "packed", "dispatched", "delivered"].includes(o.status),
  ).length;
  const totalOrderValue = sumInrAmounts(
    orders.filter((o) => o.status !== "cancelled").map((o) => o.total_amount),
  );
  const hasFilters = Boolean(search || statusFilter || sourceFilter || dateFilter);

  return (
    <RouteGuard
      requiredPermissions={["orders.read"]}
      allowedCategories={["platform_admin", "internal_staff"]}
    >
      <AppShell>
        <div className="space-y-5">
          {/* Flat ASL-Eats title row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
              Customer Orders
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              {canCreate ? (
                <Button type="button" onClick={() => setNewOrderOpen(true)}>
                  <Plus className="h-4 w-4" />
                  New Order
                </Button>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Orders"
              value={totalOrders}
              icon={ShoppingCart}
              variant="hero"
            />
            <KpiCard
              label="Confirmed & Beyond"
              value={confirmedCount}
              icon={CheckCircle2}
              theme="green"
            />
            <KpiCard
              label="Pending Confirmation"
              value={pendingCount}
              icon={Clock}
              theme="amber"
            />
            <KpiCard
              label="Orders Value"
              value={`₹${totalOrderValue}`}
              icon={IndianRupee}
              theme="teal"
            />
          </div>

          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-primary" />
                <h2 className="text-[15px] font-bold text-foreground">Order directory</h2>
              </div>

              <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1">
                {[
                  { key: "", label: "All" },
                  { key: "pending", label: "Pending" },
                  { key: "confirmed", label: "Confirmed" },
                  { key: "delivered", label: "Delivered" },
                  { key: "cancelled", label: "Cancelled" },
                ].map((tab) => {
                  const active = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key || "all"}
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
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search order #, customer name, mobile..."
                className="min-w-[220px] flex-1"
              />
              <Select
                value={statusFilter || "all"}
                onValueChange={(val) => setStatusFilter(val === "all" ? "" : val)}
              >
                <SelectTrigger className="w-[155px]">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="confirmed">Confirmed</SelectItem>
                  <SelectItem value="processing">Processing</SelectItem>
                  <SelectItem value="packed">Packed</SelectItem>
                  <SelectItem value="dispatched">Dispatched</SelectItem>
                  <SelectItem value="delivered">Delivered</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={sourceFilter || "all"}
                onValueChange={(val) => setSourceFilter(val === "all" ? "" : val)}
              >
                <SelectTrigger className="w-[155px]">
                  <SelectValue placeholder="All Sources" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Sources</SelectItem>
                  <SelectItem value="web_portal">Web Portal</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="phone_call">Phone Call</SelectItem>
                  <SelectItem value="manual">Manual</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-[160px]"
              />
              {hasFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 px-3 text-xs"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("");
                    setSourceFilter("");
                    setDateFilter("");
                  }}
                >
                  Clear
                </Button>
              ) : null}
            </div>

            {canUpdate && selectedPendingIds.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-primary/5 px-4 py-2.5 text-xs">
                <span className="font-semibold text-foreground">
                  {selectedPendingIds.length} pending order(s) selected
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedPendingIds([])}
                    disabled={bulkConfirmMutation.isPending}
                  >
                    Clear Selection
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => bulkConfirmMutation.mutate(selectedPendingIds)}
                    disabled={bulkConfirmMutation.isPending}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {bulkConfirmMutation.isPending
                      ? "Confirming..."
                      : `Confirm Selected (${selectedPendingIds.length})`}
                  </Button>
                </div>
              </div>
            ) : null}

            <CardContent className="p-0">
              <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] table-fixed border-collapse text-left text-[13px]">
                <thead className="border-b bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    {canUpdate ? (
                      <th className="w-[4%] whitespace-nowrap px-4 py-3 align-middle">
                        <div className="flex items-center justify-center">
                          <input
                            type="checkbox"
                            aria-label="Select all pending orders"
                            checked={allPendingSelected}
                            disabled={pendingOrders.length === 0}
                            onChange={(e) =>
                              setSelectedPendingIds(
                                e.target.checked ? pendingOrders.map((o) => o.id) : [],
                              )
                            }
                            className="block h-4 w-4 cursor-pointer rounded border-input accent-primary disabled:cursor-not-allowed"
                          />
                        </div>
                      </th>
                    ) : null}
                    <th className="w-[13%] whitespace-nowrap px-4 py-3">Order #</th>
                    <th className={cn("whitespace-nowrap px-4 py-3", canUpdate ? "w-[21%]" : "w-[25%]")}>
                      Customer
                    </th>
                    <th className="w-[11%] whitespace-nowrap px-4 py-3">Source</th>
                    <th className="w-[11%] whitespace-nowrap px-4 py-3">Delivery Date</th>
                    <th className="w-[9%] whitespace-nowrap px-4 py-3">Items</th>
                    <th className="w-[10%] whitespace-nowrap px-4 py-3">Total</th>
                    <th className="w-[8%] whitespace-nowrap px-4 py-3">Status</th>
                    <th className="w-[7%] whitespace-nowrap px-4 py-3">Payment</th>
                    <th className="w-[6%] whitespace-nowrap px-4 py-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {orders.map((order) => {
                    const isPending = order.status === "pending";
                    const isSelected = selectedPendingIds.includes(order.id);
                    return (
                    <tr key={order.id} className="transition-colors hover:bg-muted/30">
                      {canUpdate ? (
                        <td className="w-[4%] px-4 py-3 align-middle">
                          {isPending ? (
                            <div className="flex items-center justify-center">
                              <input
                                type="checkbox"
                                aria-label={`Select order ${order.order_number}`}
                                checked={isSelected}
                                onChange={(e) =>
                                  setSelectedPendingIds((prev) =>
                                    e.target.checked
                                      ? [...prev, order.id]
                                      : prev.filter((id) => id !== order.id),
                                  )
                                }
                                className="block h-4 w-4 cursor-pointer rounded border-input accent-primary"
                              />
                            </div>
                          ) : null}
                        </td>
                      ) : null}
                      <td className="whitespace-nowrap px-4 py-3 align-middle">
                        <button
                          type="button"
                          onClick={() => setViewingOrderId(order.id)}
                          className="font-medium tabular-nums text-foreground transition-colors hover:text-primary hover:underline"
                        >
                          {order.order_number}
                        </button>
                      </td>
                      <td className="truncate px-4 py-3 align-middle">
                        <span className="font-medium text-foreground">{order.customer_name}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-middle text-muted-foreground">
                        {formatOrderSource(order.source)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-middle tabular-nums text-muted-foreground">
                        {order.requested_delivery_date}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-middle">
                        <StatusBadge variant="neutral">
                          {order.item_count} {order.item_count === 1 ? "item" : "items"}
                        </StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-middle font-medium tabular-nums text-foreground">
                        ₹{order.total_amount}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-middle">
                        <StatusBadge variant={statusVariant(order.status)} className="capitalize">
                          {order.status.replace("_", " ")}
                        </StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-middle">
                        <StatusBadge variant="neutral" className="capitalize">
                          {order.payment_status.replace("_", " ")}
                        </StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-center align-middle">
                        <div className="flex justify-center">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-lg"
                                aria-label={`Actions for ${order.order_number}`}
                              >
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-48">
                              <DropdownMenuItem
                                onSelect={() => setViewingOrderId(order.id)}
                                className="cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View
                              </DropdownMenuItem>
                              {canUpdate ? (
                                order.status === "pending" ? (
                                  <DropdownMenuItem
                                    onSelect={() => setEditingOrderId(order.id)}
                                    className="cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    Edit
                                  </DropdownMenuItem>
                                ) : (
                                  <DropdownMenuItem
                                    disabled
                                    className="cursor-not-allowed opacity-60"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    <span>Edit (pending only)</span>
                                  </DropdownMenuItem>
                                )
                              ) : null}
                              {canUpdate && order.status === "pending" ? (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    disabled={confirmMutation.isPending}
                                    onSelect={() => confirmMutation.mutate(order.id)}
                                    className="cursor-pointer text-primary focus:text-primary"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Confirm Order
                                  </DropdownMenuItem>
                                </>
                              ) : null}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {!ordersQuery.isLoading && orders.length === 0 ? (
                    <tr>
                      <td colSpan={canUpdate ? 10 : 9} className="px-4 py-12 text-center">
                        <p className="text-sm font-medium text-foreground">No orders found</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {hasFilters
                            ? "Try adjusting or clearing your filters."
                            : "Create your first commercial customer order using New Order above."}
                        </p>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
              </div>
              {ordersQuery.data?.meta ? (
                <Pagination
                  className="border-t border-border"
                  page={ordersQuery.data.meta.page}
                  totalPages={ordersQuery.data.meta.total_pages}
                  totalItems={ordersQuery.data.meta.total_items}
                  pageSize={pageSize}
                  onPageChange={(nextPage) => {
                    setPage(nextPage);
                    setSelectedPendingIds([]);
                  }}
                  onPageSizeChange={(nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                    setSelectedPendingIds([]);
                  }}
                />
              ) : null}
            </CardContent>
          </Card>
        </div>
        <NewOrderDialog open={newOrderOpen} onOpenChange={setNewOrderOpen} />
        <OrderDetailDialog
          orderId={viewingOrderId}
          open={Boolean(viewingOrderId)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setViewingOrderId(null);
          }}
          onEdit={(id) => setEditingOrderId(id)}
        />
        <EditOrderDialog
          orderId={editingOrderId}
          open={Boolean(editingOrderId)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setEditingOrderId(null);
          }}
        />
      </AppShell>
    </RouteGuard>
  );
}
