"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Download,
  Eye,
  MessageCircle,
  MoreVertical,
  Package,
  Pencil,
  Phone,
  Power,
  Sprout,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/error-state";
import { KpiCard } from "@/components/shared/kpi-card";
import { Pagination } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { AddFarmerDialog } from "@/features/farmers/add-farmer-dialog";
import { EditFarmerDialog } from "@/features/farmers/edit-farmer-dialog";
import { FarmerDetailDialog } from "@/features/farmers/farmer-detail-dialog";
import { cn } from "@/lib/utils";
import { farmersService } from "@/services/farmers.service";
import type { FarmerListItem } from "@/types/farmer";

function formatCommMethod(method: string): string {
  switch (method) {
    case "whatsapp":
      return "WhatsApp";
    case "phone_call":
      return "Phone Call";
    case "phone":
      return "Phone";
    default:
      return method.replace(/_/g, " ");
  }
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export default function FarmersListPage() {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [district, setDistrict] = React.useState("all");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [addOpen, setAddOpen] = React.useState(false);
  const [viewingFarmerId, setViewingFarmerId] = React.useState<string | null>(null);
  const [editingFarmerId, setEditingFarmerId] = React.useState<string | null>(null);
  const [confirmFarmer, setConfirmFarmer] = React.useState<FarmerListItem | null>(null);

  const summaryQuery = useQuery({
    queryKey: ["farmers-summary"],
    queryFn: farmersService.getSummary,
    staleTime: 30_000,
  });

  const allDistrictsQuery = useQuery({
    queryKey: ["farmers-districts"],
    queryFn: async () => {
      const res = await farmersService.list({ page: 1, page_size: 100 });
      const unique = new Set<string>();
      for (const f of res.data) {
        if (f.district?.trim()) unique.add(f.district.trim());
      }
      return Array.from(unique).sort((a, b) => a.localeCompare(b));
    },
    staleTime: 60_000,
  });

  const farmersQuery = useQuery({
    queryKey: ["admin-farmers", { search, statusFilter, district, page, pageSize }],
    queryFn: () =>
      farmersService.list({
        search: search || undefined,
        status: statusFilter === "all" ? undefined : statusFilter,
        district: district === "all" ? undefined : district,
        page,
        page_size: pageSize,
      }),
  });

  const toggleStatusMut = useMutation({
    mutationFn: (row: FarmerListItem) =>
      row.status === "active"
        ? farmersService.deactivate(row.id)
        : farmersService.activate(row.id),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-farmers"] });
      void queryClient.invalidateQueries({ queryKey: ["farmers-summary"] });
      notify({
        title: `Farmer ${updated.status === "active" ? "activated" : "deactivated"}`,
        variant: updated.status === "active" ? "success" : "warning",
      });
    },
    onError: (err: Error) =>
      notify({ title: "Failed to update status", description: err.message, variant: "destructive" }),
  });

  const columns: DataTableColumn<FarmerListItem>[] = [
    {
      key: "code",
      header: "Farmer ID",
      className: "w-[9%] whitespace-nowrap",
      render: (r) => (
        <span className="font-medium tabular-nums text-foreground">{r.farmer_code}</span>
      ),
    },
    {
      key: "name",
      header: "Farmer Name",
      className: "w-[15%] whitespace-nowrap",
      render: (r) => <span className="font-medium text-foreground">{r.full_name}</span>,
    },
    {
      key: "mobile",
      header: "Mobile Number",
      className: "w-[15%] whitespace-nowrap",
      render: (r) => (
        <span className="tabular-nums text-muted-foreground">{r.mobile_number}</span>
      ),
    },
    {
      key: "location",
      header: "Village / District",
      className: "w-[19%] whitespace-nowrap",
      render: (r) => (
        <span className="text-muted-foreground">
          {r.village}, {r.district}
        </span>
      ),
    },
    {
      key: "comm",
      header: "Comm / Lang",
      className: "w-[14%] whitespace-nowrap",
      render: (r) => (
        <span className="text-muted-foreground">
          {formatCommMethod(r.preferred_communication)} ·{" "}
          {r.preferred_language === "hi" ? "Hindi" : "English"}
        </span>
      ),
    },
    {
      key: "avail",
      header: "Produce",
      className: "w-[10%] whitespace-nowrap",
      render: (r) => (
        <StatusBadge variant="neutral">
          {r.availability_count} {r.availability_count === 1 ? "item" : "items"}
        </StatusBadge>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-[10%] whitespace-nowrap",
      render: (r) => (
        <StatusBadge
          variant={r.status === "active" ? "success" : "destructive"}
          className="capitalize"
        >
          {r.status}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "w-[8%] whitespace-nowrap text-center",
      render: (r) => {
        const waDigits = r.mobile_number.replace(/\D/g, "");
        return (
          <div className="flex justify-center">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-lg"
                  aria-label={`Actions for ${r.full_name}`}
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem
                  onSelect={() => setViewingFarmerId(r.id)}
                  className="cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" />
                  View
                </DropdownMenuItem>
                {hasPermission("farmers.update") ? (
                  <DropdownMenuItem
                    onSelect={() => setEditingFarmerId(r.id)}
                    className="cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <a href={`tel:${r.mobile_number}`} className="cursor-pointer">
                    <Phone className="h-3.5 w-3.5" />
                    Call
                  </a>
                </DropdownMenuItem>
                {waDigits ? (
                  <DropdownMenuItem asChild>
                    <a
                      href={`https://wa.me/${waDigits}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cursor-pointer"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>
                  </DropdownMenuItem>
                ) : null}
                {hasPermission("farmers.update") ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => setConfirmFarmer(r)}
                      className={
                        r.status === "active"
                          ? "cursor-pointer text-destructive focus:text-destructive"
                          : "cursor-pointer text-primary focus:text-primary"
                      }
                    >
                      <Power className="h-3.5 w-3.5" />
                      {r.status === "active" ? "Deactivate" : "Activate"}
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  const handleExportCsv = () => {
    const rowsData = farmersQuery.data?.data ?? [];
    if (rowsData.length === 0) return;
    const header =
      "farmer_code,full_name,mobile_number,village,district,preferred_communication,preferred_language,availability_count,status";
    const rows = rowsData.map((r) =>
      [
        csvCell(r.farmer_code),
        csvCell(r.full_name),
        csvCell(r.mobile_number),
        csvCell(r.village),
        csvCell(r.district),
        csvCell(r.preferred_communication),
        csvCell(r.preferred_language),
        csvCell(r.availability_count),
        csvCell(r.status),
      ].join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "farmers-export.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = summaryQuery.data;
  const statusTabs = [
    { key: "all", label: "All", count: summary?.total_farmers ?? 0 },
    { key: "active", label: "Active", count: summary?.active_farmers ?? 0 },
    { key: "inactive", label: "Inactive", count: summary?.inactive_farmers ?? 0 },
  ];

  return (
    <RouteGuard requiredPermissions={["farmers.read"]}>
      <AppShell>
        {/* Flat ASL-Eats title row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">Farmers</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              disabled={(farmersQuery.data?.data ?? []).length === 0}
              onClick={handleExportCsv}
            >
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            {hasPermission("farmers.create") ? (
              <Button type="button" onClick={() => setAddOpen(true)}>
                <UserPlus className="h-4 w-4" />
                Add Farmer
              </Button>
            ) : null}
          </div>
        </div>

        {/* 4-column KPI strip with signature teal hero card */}
        {summaryQuery.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
          </div>
        ) : summary ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Farmers"
              value={summary.total_farmers}
              icon={Users}
              variant="hero"
            />
            <KpiCard
              label="Active Farmers"
              value={summary.active_farmers}
              icon={CheckCircle2}
              theme="green"
            />
            <KpiCard
              label="Inactive Farmers"
              value={summary.inactive_farmers}
              icon={UserX}
              theme="amber"
            />
            <KpiCard
              label="Produce Listings"
              value={summary.total_availability_listings}
              icon={Package}
              theme="teal"
            />
          </div>
        ) : null}

        {/* Unified directory card with segmented tabs & full-width filter toolbar */}
        {farmersQuery.isError ? (
          <ErrorState
            message={farmersQuery.error.message}
            onRetry={() => void farmersQuery.refetch()}
          />
        ) : (
          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Sprout className="h-5 w-5 shrink-0 text-primary" />
                <h2 className="text-lg font-bold leading-tight text-foreground">
                  Farmer Directory
                </h2>
              </div>

              <div className="inline-flex items-center gap-1 rounded-xl bg-muted p-1">
                {statusTabs.map((tab) => {
                  const active = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setStatusFilter(tab.key);
                        setPage(1);
                      }}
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

            <div className="grid gap-3 border-b border-border px-5 py-3 sm:grid-cols-[1fr_200px_180px]">
              <SearchInput
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  setPage(1);
                }}
                placeholder="Search farmer ID, name, mobile or village"
                className="w-full"
              />

              <Select
                value={district}
                onValueChange={(val) => {
                  setDistrict(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Districts" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Districts</SelectItem>
                  {(allDistrictsQuery.data ?? []).map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <DataTable
              columns={columns}
              data={farmersQuery.data?.data ?? []}
              rowKey={(r) => r.id}
              isLoading={farmersQuery.isLoading}
              emptyTitle="No farmers found"
              emptyDescription="New farmers will appear here as they are added."
              className="rounded-none border-0 shadow-none"
            />

            {farmersQuery.data && farmersQuery.data.data.length > 0 ? (
              <Pagination
                className="border-t border-border"
                page={farmersQuery.data.meta.page}
                totalPages={farmersQuery.data.meta.total_pages}
                totalItems={farmersQuery.data.meta.total_items}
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
        <AddFarmerDialog open={addOpen} onOpenChange={setAddOpen} />
        <FarmerDetailDialog
          farmerId={viewingFarmerId}
          open={Boolean(viewingFarmerId)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setViewingFarmerId(null);
          }}
          onEdit={(id) => setEditingFarmerId(id)}
        />
        <EditFarmerDialog
          farmerId={editingFarmerId}
          open={Boolean(editingFarmerId)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setEditingFarmerId(null);
          }}
        />
        <ConfirmDialog
          open={Boolean(confirmFarmer)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setConfirmFarmer(null);
          }}
          title={
            confirmFarmer?.status === "active" ? "Deactivate Farmer" : "Activate Farmer"
          }
          description={
            confirmFarmer?.status === "active"
              ? `${confirmFarmer.full_name} will be excluded from active procurement workflows.`
              : `${confirmFarmer?.full_name ?? "This farmer"} will be marked active for procurement.`
          }
          variant={confirmFarmer?.status === "active" ? "destructive" : "default"}
          onConfirm={() => {
            if (confirmFarmer) {
              toggleStatusMut.mutate(confirmFarmer);
              setConfirmFarmer(null);
            }
          }}
        />
      </AppShell>
    </RouteGuard>
  );
}
