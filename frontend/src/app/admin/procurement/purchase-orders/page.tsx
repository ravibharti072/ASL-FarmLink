"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ClipboardList,
  Eye,
  MoreVertical,
  Plus,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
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
import { PurchaseOrderDetailDialog } from "@/features/procurement/purchase-order-detail-dialog";
import { cn } from "@/lib/utils";
import { procurementService } from "@/services/procurement.service";

function poVariant(status: string): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (status === "confirmed" || status === "received") return "success";
  if (status === "cancelled") return "destructive";
  if (status === "awaiting_confirmation" || status === "partially_confirmed") return "warning";
  return "default";
}

export default function PurchaseOrdersListPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("procurement.manage");

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [responseFilter, setResponseFilter] = React.useState("");
  const [dateFilter, setDateFilter] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [viewingPoId, setViewingPoId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setPage(1);
  }, [search, statusFilter, responseFilter, dateFilter]);

  const posQuery = useQuery({
    queryKey: ["purchase-orders", search, statusFilter, responseFilter, dateFilter, page, pageSize],
    queryFn: () =>
      procurementService.listPurchaseOrders({
        search: search || undefined,
        status: statusFilter || undefined,
        farmer_response: responseFilter || undefined,
        demand_date: dateFilter || undefined,
        page,
        page_size: pageSize,
      }),
  });

  const pos = posQuery.data?.data ?? [];
  const meta = posQuery.data?.meta;
  const hasFilters = Boolean(search || statusFilter || responseFilter || dateFilter);

  const statusTabs = [
    { key: "", label: "All" },
    { key: "draft", label: "Draft" },
    { key: "awaiting_confirmation", label: "Awaiting" },
    { key: "confirmed", label: "Confirmed" },
    { key: "received", label: "Received" },
  ];

  return (
    <RouteGuard
      requiredPermissions={["procurement.read"]}
      allowedCategories={["platform_admin", "internal_staff"]}
    >
      <AppShell>
        <div className="space-y-5">
          {/* Flat ASL-Eats title row matching Procurement / Orders / Farmers */}
          <div className="flex min-h-[38px] flex-wrap items-center justify-between gap-3">
            <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
              Farmer Purchase Orders
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline">
                <Link href="/admin/procurement">
                  <ArrowLeft className="h-4 w-4" />
                  Demand Planning
                </Link>
              </Button>
              {canManage ? (
                <Button asChild>
                  <Link href="/admin/procurement/purchase-orders/new">
                    <Plus className="h-4 w-4" />
                    Create PO
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>

          {/* Unified directory card */}
          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <ClipboardList className="h-5 w-5 shrink-0 text-primary" />
                <h2 className="text-lg font-bold leading-tight text-foreground">
                  Purchase Order Directory
                </h2>
              </div>

              <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1">
                {statusTabs.map((tab) => {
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
                placeholder="Search PO #, farmer name, mobile..."
                className="min-w-[220px] flex-1"
              />
              <Select
                value={statusFilter || "all"}
                onValueChange={(val) => setStatusFilter(val === "all" ? "" : val)}
              >
                <SelectTrigger className="w-[175px]">
                  <SelectValue placeholder="All PO Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All PO Statuses</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="awaiting_confirmation">Awaiting Confirmation</SelectItem>
                  <SelectItem value="confirmed">Confirmed</SelectItem>
                  <SelectItem value="partially_confirmed">Partially Confirmed</SelectItem>
                  <SelectItem value="ready_for_collection">Ready for Collection</SelectItem>
                  <SelectItem value="received">Received</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={responseFilter || "all"}
                onValueChange={(val) => setResponseFilter(val === "all" ? "" : val)}
              >
                <SelectTrigger className="w-[185px]">
                  <SelectValue placeholder="All Farmer Responses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Farmer Responses</SelectItem>
                  <SelectItem value="awaiting_response">Awaiting Response</SelectItem>
                  <SelectItem value="accepted">Accepted</SelectItem>
                  <SelectItem value="partially_accepted">Partially Accepted</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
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
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("");
                    setResponseFilter("");
                    setDateFilter("");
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
                          ₹{po.total_amount}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <StatusBadge variant={poVariant(po.status)}>
                            {po.status.replace(/_/g, " ")}
                          </StatusBadge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <StatusBadge variant="neutral">
                            {po.farmer_response.replace(/_/g, " ")}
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
                              <DropdownMenuContent align="end" className="w-40">
                                <DropdownMenuItem
                                  onSelect={() => setViewingPoId(po.id)}
                                  className="cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  View
                                </DropdownMenuItem>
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
                            {hasFilters
                              ? "Try adjusting or clearing your filters."
                              : "Create your first farmer purchase order using Create PO above."}
                          </p>
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              {meta ? (
                <Pagination
                  className="border-t border-border"
                  page={meta.page}
                  totalPages={meta.total_pages}
                  totalItems={meta.total_items}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={(nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                  }}
                />
              ) : null}
            </CardContent>
          </Card>
        </div>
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
