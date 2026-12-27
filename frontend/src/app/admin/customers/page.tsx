"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CheckCircle2,
  Download,
  Eye,
  MessageCircle,
  MoreVertical,
  Pencil,
  Phone,
  Power,
  ShoppingCart,
  Upload,
  UserPlus,
  UserX,
  Users,
  UtensilsCrossed,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { AddCustomerDialog } from "@/features/customers/add-customer-dialog";
import { CustomerDetailDialog } from "@/features/customers/customer-detail-dialog";
import { EditCustomerDialog } from "@/features/customers/edit-customer-dialog";
import { cn } from "@/lib/utils";
import { customersService } from "@/services/customers.service";
import type { CustomerCSVImportResult, CustomerListItem } from "@/types/customer";

function formatOrderingMethod(method: string): string {
  switch (method) {
    case "whatsapp":
      return "WhatsApp";
    case "web_portal":
      return "Web Portal";
    case "phone_call":
      return "Phone Call";
    default:
      return method.replace(/_/g, " ");
  }
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export default function CustomersListPage() {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState("");
  const [customerType, setCustomerType] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  const [addOpen, setAddOpen] = React.useState(false);
  const [viewingCustomerId, setViewingCustomerId] = React.useState<string | null>(null);
  const [editingCustomerId, setEditingCustomerId] = React.useState<string | null>(null);
  const [confirmCustomer, setConfirmCustomer] = React.useState<CustomerListItem | null>(null);
  const [csvOpen, setCsvOpen] = React.useState(false);
  const [csvText, setCsvText] = React.useState(
    "business_name,contact_person_name,mobile_number,customer_type,delivery_address,preferred_ordering_method,payment_terms\n",
  );
  const [csvResult, setCsvResult] = React.useState<CustomerCSVImportResult | null>(null);

  const summaryQuery = useQuery({
    queryKey: ["customers-summary"],
    queryFn: async () => {
      const [all, active, inactive, restaurants] = await Promise.all([
        customersService.list({ page: 1, page_size: 1 }),
        customersService.list({ status: "active", page: 1, page_size: 1 }),
        customersService.list({ status: "inactive", page: 1, page_size: 1 }),
        customersService.list({ customer_type: "restaurant", page: 1, page_size: 1 }),
      ]);
      return {
        total: all.meta.total_items,
        active: active.meta.total_items,
        inactive: inactive.meta.total_items,
        restaurants: restaurants.meta.total_items,
      };
    },
    staleTime: 30_000,
  });

  const query = useQuery({
    queryKey: ["admin-customers", { search, customerType, statusFilter, page, pageSize }],
    queryFn: () =>
      customersService.list({
        search: search || undefined,
        customer_type: customerType === "all" ? undefined : customerType,
        status: statusFilter === "all" ? undefined : statusFilter,
        page,
        page_size: pageSize,
      }),
  });

  const toggleStatusMut = useMutation({
    mutationFn: (row: CustomerListItem) =>
      row.status === "active"
        ? customersService.deactivate(row.id)
        : customersService.activate(row.id),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customers-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      notify({
        title: `Customer ${updated.status === "active" ? "activated" : "deactivated"}`,
        variant: updated.status === "active" ? "success" : "warning",
      });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const importMut = useMutation({
    mutationFn: customersService.importCsv,
    onSuccess: (res) => {
      setCsvResult(res);
      void queryClient.invalidateQueries({ queryKey: ["admin-customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customers-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      notify({
        title: `Imported ${res.created_count} customer(s)`,
        variant: res.errors.length > 0 ? "warning" : "success",
      });
    },
    onError: (err: Error) =>
      notify({ title: "CSV import failed", description: err.message, variant: "destructive" }),
  });

  const columns: DataTableColumn<CustomerListItem>[] = [
    {
      key: "code",
      header: "Customer ID",
      className: "w-[10%] whitespace-nowrap",
      render: (r) => (
        <span className="font-medium tabular-nums text-foreground">{r.customer_code}</span>
      ),
    },
    {
      key: "business",
      header: "Business Name",
      className: "w-[21%] whitespace-nowrap",
      render: (r) => (
        <span className="block truncate font-medium text-foreground" title={r.business_name}>
          {r.business_name}
        </span>
      ),
    },
    {
      key: "contact",
      header: "Contact Person",
      className: "w-[13%] whitespace-nowrap",
      render: (r) => (
        <span className="block truncate text-muted-foreground" title={r.contact_person_name}>
          {r.contact_person_name}
        </span>
      ),
    },
    {
      key: "mobile",
      header: "Mobile Number",
      className: "w-[13%] whitespace-nowrap",
      render: (r) => (
        <span className="tabular-nums text-muted-foreground">{r.mobile_number}</span>
      ),
    },
    {
      key: "type",
      header: "Type",
      className: "w-[12%] whitespace-nowrap",
      render: (r) => (
        <span className="capitalize text-muted-foreground">
          {r.customer_type.replace(/_/g, " ")}
        </span>
      ),
    },
    {
      key: "channel",
      header: "Order / Terms",
      className: "w-[15%] whitespace-nowrap",
      render: (r) => (
        <span className="text-muted-foreground">
          {formatOrderingMethod(r.preferred_ordering_method)} ·{" "}
          <span className="capitalize">{r.payment_terms}</span>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-[9%] whitespace-nowrap",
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
      className: "w-[7%] whitespace-nowrap text-center",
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
                  aria-label={`Actions for ${r.business_name}`}
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem
                  onSelect={() => setViewingCustomerId(r.id)}
                  className="cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" />
                  View
                </DropdownMenuItem>
                {hasPermission("customers.update") ? (
                  <DropdownMenuItem
                    onSelect={() => setEditingCustomerId(r.id)}
                    className="cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </DropdownMenuItem>
                ) : null}
                {hasPermission("orders.create") && r.status === "active" ? (
                  <DropdownMenuItem asChild>
                    <Link
                      href={`/admin/orders/new?customer_id=${r.id}`}
                      className="cursor-pointer"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      Create Order
                    </Link>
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
                {hasPermission("customers.update") ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => setConfirmCustomer(r)}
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
    const rowsData = query.data?.data ?? [];
    if (rowsData.length === 0) return;
    const header =
      "customer_code,business_name,contact_person_name,mobile_number,customer_type,ordering_method,payment_terms,status";
    const rows = rowsData.map((r) =>
      [
        csvCell(r.customer_code),
        csvCell(r.business_name),
        csvCell(r.contact_person_name),
        csvCell(r.mobile_number),
        csvCell(r.customer_type),
        csvCell(r.preferred_ordering_method),
        csvCell(r.payment_terms),
        csvCell(r.status),
      ].join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "customers-export.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = summaryQuery.data;
  const statusTabs = [
    { key: "all", label: "All", count: summary?.total ?? 0 },
    { key: "active", label: "Active", count: summary?.active ?? 0 },
    { key: "inactive", label: "Inactive", count: summary?.inactive ?? 0 },
  ];

  return (
    <RouteGuard requiredPermissions={["customers.read"]}>
      <AppShell>
        {/* Flat ASL-Eats title row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
            Customers
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              disabled={(query.data?.data ?? []).length === 0}
              onClick={handleExportCsv}
            >
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            {hasPermission("customers.create") ? (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setCsvResult(null);
                    setCsvOpen(true);
                  }}
                >
                  <Upload className="h-4 w-4" />
                  Import CSV
                </Button>
                <Button type="button" onClick={() => setAddOpen(true)}>
                  <UserPlus className="h-4 w-4" />
                  Add Customer
                </Button>
              </>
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
              label="Total Customers"
              value={summary.total}
              icon={Users}
              variant="hero"
            />
            <KpiCard
              label="Active Customers"
              value={summary.active}
              icon={CheckCircle2}
              theme="green"
            />
            <KpiCard
              label="Inactive Customers"
              value={summary.inactive}
              icon={UserX}
              theme="amber"
            />
            <KpiCard
              label="Restaurants"
              value={summary.restaurants}
              icon={UtensilsCrossed}
              theme="teal"
            />
          </div>
        ) : null}

        {/* Unified directory card with segmented tabs & full-width filter toolbar */}
        {query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        ) : (
          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Building2 className="h-5 w-5 shrink-0 text-primary" />
                <h2 className="text-lg font-bold leading-tight text-foreground">
                  Customer Directory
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
                placeholder="Search customer ID, business, contact or mobile"
                className="w-full"
              />

              <Select
                value={customerType}
                onValueChange={(val) => {
                  setCustomerType(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="restaurant">Restaurant</SelectItem>
                  <SelectItem value="hotel">Hotel</SelectItem>
                  <SelectItem value="cafe">Café</SelectItem>
                  <SelectItem value="caterer">Caterer</SelectItem>
                  <SelectItem value="supermarket">Supermarket</SelectItem>
                  <SelectItem value="cloud_kitchen">Cloud Kitchen</SelectItem>
                  <SelectItem value="institution">Institution</SelectItem>
                  <SelectItem value="street_food_vendor">Street Food Vendor</SelectItem>
                  <SelectItem value="vegetable_seller">Vegetable Seller</SelectItem>
                  <SelectItem value="fruit_seller">Fruit Seller</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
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
              data={query.data?.data ?? []}
              rowKey={(r) => r.id}
              isLoading={query.isLoading}
              emptyTitle="No customers registered yet"
              emptyDescription="Add a commercial customer or import an existing CSV list."
              className="rounded-none border-0 shadow-none"
            />

            {query.data && query.data.data.length > 0 ? (
              <Pagination
                className="border-t border-border"
                page={query.data.meta.page}
                totalPages={query.data.meta.total_pages}
                totalItems={query.data.meta.total_items}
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

        <AddCustomerDialog open={addOpen} onOpenChange={setAddOpen} />
        <CustomerDetailDialog
          customerId={viewingCustomerId}
          open={Boolean(viewingCustomerId)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setViewingCustomerId(null);
          }}
          onEdit={(id) => setEditingCustomerId(id)}
        />
        <EditCustomerDialog
          customerId={editingCustomerId}
          open={Boolean(editingCustomerId)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setEditingCustomerId(null);
          }}
        />
        <ConfirmDialog
          open={Boolean(confirmCustomer)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setConfirmCustomer(null);
          }}
          title={
            confirmCustomer?.status === "active"
              ? "Deactivate Customer"
              : "Activate Customer"
          }
          description={
            confirmCustomer?.status === "active"
              ? `${confirmCustomer.business_name} will be excluded from active ordering workflows.`
              : `${confirmCustomer?.business_name ?? "This customer"} will be marked active for ordering.`
          }
          variant={confirmCustomer?.status === "active" ? "destructive" : "default"}
          onConfirm={() => {
            if (confirmCustomer) {
              toggleStatusMut.mutate(confirmCustomer);
              setConfirmCustomer(null);
            }
          }}
        />

        <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>Import Customers via CSV</DialogTitle>
              <DialogDescription>
                Upload a CSV file or paste CSV rows. Required columns: business_name,
                contact_person_name, mobile_number, customer_type, delivery_address.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setCsvText(await file.text());
                  }
                }}
                className="text-xs"
              />

              <textarea
                rows={6}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs"
              />

              {csvResult ? (
                <div className="rounded-md border bg-muted/40 p-3 text-xs">
                  <p className="font-semibold">
                    Created: {csvResult.created_count} · Skipped: {csvResult.skipped_count}
                  </p>
                  {csvResult.errors.length > 0 ? (
                    <ul className="mt-1 max-h-28 space-y-0.5 overflow-y-auto text-destructive">
                      {csvResult.errors.map((err, i) => (
                        <li key={i}>
                          Row {err.row}: {err.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setCsvOpen(false)}>
                Close
              </Button>
              <Button
                disabled={importMut.isPending}
                onClick={() => importMut.mutate(csvText)}
              >
                {importMut.isPending ? "Importing..." : "Run Import"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </AppShell>
    </RouteGuard>
  );
}
