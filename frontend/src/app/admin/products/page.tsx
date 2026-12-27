"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Download,
  Eye,
  FolderTree,
  MoreVertical,
  Package,
  PackagePlus,
  PackageX,
  Pencil,
  Power,
  Upload,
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
import { AddProductDialog } from "@/features/products/add-product-dialog";
import { CategoriesDialog } from "@/features/products/categories-dialog";
import { EditProductDialog } from "@/features/products/edit-product-dialog";
import { ProductDetailDialog } from "@/features/products/product-detail-dialog";
import { cn } from "@/lib/utils";
import { productsService } from "@/services/products.service";
import type { ProductCSVImportResult, ProductListItem } from "@/types/product";

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export default function ProductsListPage() {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  const [addOpen, setAddOpen] = React.useState(false);
  const [categoriesOpen, setCategoriesOpen] = React.useState(false);
  const [viewingProductId, setViewingProductId] = React.useState<string | null>(null);
  const [editingProductId, setEditingProductId] = React.useState<string | null>(null);
  const [confirmProduct, setConfirmProduct] = React.useState<ProductListItem | null>(null);
  const [csvOpen, setCsvOpen] = React.useState(false);
  const [csvText, setCsvText] = React.useState(
    "name,hindi_name,category,base_unit,alternative_names,farmer_purchase_price,customer_selling_price\n",
  );
  const [csvResult, setCsvResult] = React.useState<ProductCSVImportResult | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ["product-categories"],
    queryFn: () => productsService.listCategories(false),
  });

  const summaryQuery = useQuery({
    queryKey: ["products-summary"],
    queryFn: async () => {
      const [all, active, inactive] = await Promise.all([
        productsService.list({ page: 1, page_size: 1 }),
        productsService.list({ status: "active", page: 1, page_size: 1 }),
        productsService.list({ status: "inactive", page: 1, page_size: 1 }),
      ]);
      return {
        total: all.meta.total_items,
        active: active.meta.total_items,
        inactive: inactive.meta.total_items,
      };
    },
    staleTime: 30_000,
  });

  const productsQuery = useQuery({
    queryKey: ["admin-products", { search, categoryId, statusFilter, page, pageSize }],
    queryFn: () =>
      productsService.list({
        search: search || undefined,
        category_id: categoryId === "all" ? undefined : categoryId,
        status: statusFilter === "all" ? undefined : statusFilter,
        page,
        page_size: pageSize,
      }),
  });

  const toggleStatusMut = useMutation({
    mutationFn: (row: ProductListItem) =>
      row.status === "active"
        ? productsService.deactivate(row.id)
        : productsService.activate(row.id),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-summary"] });
      notify({
        title: `Product ${updated.status === "active" ? "activated" : "deactivated"}`,
        variant: updated.status === "active" ? "success" : "warning",
      });
    },
  });

  const importMut = useMutation({
    mutationFn: productsService.importCsv,
    onSuccess: (res) => {
      setCsvResult(res);
      void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-summary"] });
      notify({
        title: `Imported ${res.created_count} product(s)`,
        variant: res.errors.length > 0 ? "warning" : "success",
      });
    },
    onError: (err: Error) =>
      notify({ title: "CSV import failed", description: err.message, variant: "destructive" }),
  });

  const columns: DataTableColumn<ProductListItem>[] = [
    {
      key: "code",
      header: "Product ID",
      className: "w-[11%] whitespace-nowrap",
      render: (r) => (
        <span className="font-medium tabular-nums text-foreground">{r.product_code}</span>
      ),
    },
    {
      key: "name",
      header: "Product",
      className: "w-[30%]",
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">
            {r.name} <span className="text-muted-foreground">({r.hindi_name})</span>
          </p>
          {r.alternative_names.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              AKA: {r.alternative_names.join(", ")}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      className: "w-[15%] whitespace-nowrap",
      render: (r) => <StatusBadge variant="neutral">{r.category_name}</StatusBadge>,
    },
    {
      key: "unit",
      header: "Base Unit",
      className: "w-[10%] whitespace-nowrap",
      render: (r) => <span className="font-medium text-muted-foreground">{r.base_unit}</span>,
    },
    {
      key: "price",
      header: "Selling Price",
      className: "w-[12%] whitespace-nowrap",
      render: (r) => (
        <span className="font-medium tabular-nums text-foreground">
          {r.current_selling_price ? `₹${r.current_selling_price}` : "-"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-[12%] whitespace-nowrap",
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
      className: "w-[10%] whitespace-nowrap text-center",
      render: (r) => (
        <div className="flex justify-center">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-lg"
                aria-label={`Actions for ${r.name}`}
              >
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem
                onSelect={() => setViewingProductId(r.id)}
                className="cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                View
              </DropdownMenuItem>
              {hasPermission("products.manage") ? (
                <>
                  <DropdownMenuItem
                    onSelect={() => setEditingProductId(r.id)}
                    className="cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => setConfirmProduct(r)}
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
      ),
    },
  ];

  const handleExportCsv = () => {
    const rowsData = productsQuery.data?.data ?? [];
    if (rowsData.length === 0) return;
    const header =
      "product_code,name,hindi_name,category_name,base_unit,current_selling_price,status";
    const rows = rowsData.map((r) =>
      [
        csvCell(r.product_code),
        csvCell(r.name),
        csvCell(r.hindi_name),
        csvCell(r.category_name),
        csvCell(r.base_unit),
        csvCell(r.current_selling_price),
        csvCell(r.status),
      ].join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "products-export.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = summaryQuery.data;
  const categoryCount = categoriesQuery.data?.length ?? 0;
  const statusTabs = [
    { key: "all", label: "All", count: summary?.total ?? 0 },
    { key: "active", label: "Active", count: summary?.active ?? 0 },
    { key: "inactive", label: "Inactive", count: summary?.inactive ?? 0 },
  ];

  return (
    <RouteGuard requiredPermissions={["products.read"]}>
      <AppShell>
        {/* Flat ASL-Eats title row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
            Product Catalogue
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => setCategoriesOpen(true)}>
              <FolderTree className="h-4 w-4" />
              Categories
            </Button>
            <Button
              variant="outline"
              disabled={(productsQuery.data?.data ?? []).length === 0}
              onClick={handleExportCsv}
            >
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            {hasPermission("products.manage") ? (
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
                  <PackagePlus className="h-4 w-4" />
                  Add Product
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
              label="Total Products"
              value={summary.total}
              icon={Package}
              variant="hero"
            />
            <KpiCard
              label="Active Products"
              value={summary.active}
              icon={CheckCircle2}
              theme="green"
            />
            <KpiCard
              label="Inactive Products"
              value={summary.inactive}
              icon={PackageX}
              theme="amber"
            />
            <KpiCard
              label="Categories"
              value={categoryCount}
              icon={FolderTree}
              theme="teal"
            />
          </div>
        ) : null}

        {/* Unified directory card with segmented tabs & full-width filter toolbar */}
        {productsQuery.isError ? (
          <ErrorState
            message={productsQuery.error.message}
            onRetry={() => void productsQuery.refetch()}
          />
        ) : (
          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Package className="h-5 w-5 shrink-0 text-primary" />
                <h2 className="text-lg font-bold leading-tight text-foreground">
                  Product Directory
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
                placeholder="Search product ID, English or Hindi name"
                className="w-full"
              />

              <Select
                value={categoryId}
                onValueChange={(val) => {
                  setCategoryId(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {(categoriesQuery.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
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
              data={productsQuery.data?.data ?? []}
              rowKey={(r) => r.id}
              isLoading={productsQuery.isLoading}
              emptyTitle="No products in catalogue"
              emptyDescription="Add a product or import your produce list via CSV."
              className="rounded-none border-0 shadow-none"
            />

            {productsQuery.data && productsQuery.data.data.length > 0 ? (
              <Pagination
                className="border-t border-border"
                page={productsQuery.data.meta.page}
                totalPages={productsQuery.data.meta.total_pages}
                totalItems={productsQuery.data.meta.total_items}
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

        <AddProductDialog open={addOpen} onOpenChange={setAddOpen} />
        <CategoriesDialog open={categoriesOpen} onOpenChange={setCategoriesOpen} />
        <ProductDetailDialog
          productId={viewingProductId}
          open={Boolean(viewingProductId)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setViewingProductId(null);
          }}
          onEdit={(id) => setEditingProductId(id)}
        />
        <EditProductDialog
          productId={editingProductId}
          open={Boolean(editingProductId)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setEditingProductId(null);
          }}
        />
        <ConfirmDialog
          open={Boolean(confirmProduct)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setConfirmProduct(null);
          }}
          title={
            confirmProduct?.status === "active"
              ? "Deactivate Product"
              : "Activate Product"
          }
          description={
            confirmProduct?.status === "active"
              ? `${confirmProduct.name} will be hidden from active ordering workflows.`
              : `${confirmProduct?.name ?? "This product"} will be marked active in the catalogue.`
          }
          variant={confirmProduct?.status === "active" ? "destructive" : "default"}
          onConfirm={() => {
            if (confirmProduct) {
              toggleStatusMut.mutate(confirmProduct);
              setConfirmProduct(null);
            }
          }}
        />

        <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>Import Products via CSV</DialogTitle>
              <DialogDescription>
                Required columns: name, hindi_name, category, base_unit. Separate multiple
                alternative_names with |.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setCsvText(await file.text());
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
