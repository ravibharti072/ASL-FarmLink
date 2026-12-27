"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderTree, MoreVertical, Plus, Power, X } from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/error-state";
import { Pagination, paginateRows } from "@/components/shared/pagination";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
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
import { cn } from "@/lib/utils";
import { productsService } from "@/services/products.service";
import type { ProductCategory } from "@/types/product";

interface CategoriesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CategoriesDialog({ open, onOpenChange }: CategoriesDialogProps) {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [addOpen, setAddOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [confirmCat, setConfirmCat] = React.useState<ProductCategory | null>(null);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  const query = useQuery({
    queryKey: ["product-categories"],
    queryFn: () => productsService.listCategories(false),
    enabled: open,
  });

  const allCategories = React.useMemo(() => query.data ?? [], [query.data]);
  const counts = React.useMemo(
    () => ({
      all: allCategories.length,
      active: allCategories.filter((c) => c.is_active).length,
      inactive: allCategories.filter((c) => !c.is_active).length,
    }),
    [allCategories],
  );

  const filteredCategories = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCategories.filter((c) => {
      if (statusFilter === "active" && !c.is_active) return false;
      if (statusFilter === "inactive" && c.is_active) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [allCategories, search, statusFilter]);

  React.useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  const pagination = React.useMemo(
    () => paginateRows(filteredCategories, page, pageSize),
    [filteredCategories, page, pageSize],
  );

  const createMut = useMutation({
    mutationFn: productsService.createCategory,
    onSuccess: () => {
      setAddOpen(false);
      setName("");
      setDescription("");
      void queryClient.invalidateQueries({ queryKey: ["product-categories"] });
      notify({ title: "Category created", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const toggleMut = useMutation({
    mutationFn: (cat: ProductCategory) =>
      productsService.updateCategory(cat.id, { is_active: !cat.is_active }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["product-categories"] });
      notify({ title: "Category status updated", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const columns: DataTableColumn<ProductCategory>[] = [
    {
      key: "name",
      header: "Category",
      className: "w-[28%] whitespace-nowrap",
      render: (r) => <span className="font-medium text-foreground">{r.name}</span>,
    },
    {
      key: "desc",
      header: "Description",
      className: "w-[44%]",
      render: (r) => (
        <span
          className="block truncate text-muted-foreground"
          title={r.description ?? undefined}
        >
          {r.description ?? "-"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-[16%] whitespace-nowrap",
      render: (r) => (
        <StatusBadge variant={r.is_active ? "success" : "destructive"}>
          {r.is_active ? "Active" : "Inactive"}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "w-[12%] whitespace-nowrap text-center",
      render: (r) =>
        hasPermission("products.manage") ? (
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
                  onSelect={() => setConfirmCat(r)}
                  className={
                    r.is_active
                      ? "cursor-pointer text-destructive focus:text-destructive"
                      : "cursor-pointer text-primary focus:text-primary"
                  }
                >
                  <Power className="h-3.5 w-3.5" />
                  {r.is_active ? "Deactivate" : "Activate"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null,
    },
  ];

  const statusTabs = [
    { key: "all", label: "All", count: counts.all },
    { key: "active", label: "Active", count: counts.active },
    { key: "inactive", label: "Inactive", count: counts.inactive },
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          hideCloseButton
          className="max-w-4xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
        >
          <DialogHeader className="flex flex-col gap-3 border-b border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <FolderTree className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <DialogTitle className="text-[18px] font-extrabold text-foreground">
                  Product Categories
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
                  Organize produce items for procurement, orders, and reporting.
                </DialogDescription>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {hasPermission("products.manage") ? (
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Add Category
                </Button>
              ) : null}
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Close dialog"
                  className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </Button>
              </DialogClose>
            </div>
          </DialogHeader>

          <div className="max-h-[76vh] overflow-y-auto bg-background/50 p-5">
            {query.isError ? (
              <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
            ) : (
              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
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

                  <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-nowrap">
                    <SearchInput
                      value={search}
                      onChange={(val) => {
                        setSearch(val);
                        setPage(1);
                      }}
                      placeholder="Search category..."
                      className="w-full sm:w-64"
                    />
                    <Select
                      value={statusFilter}
                      onValueChange={(val) => {
                        setStatusFilter(val);
                        setPage(1);
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-36">
                        <SelectValue placeholder="All Statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Statuses</SelectItem>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="inactive">Inactive</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <DataTable
                  columns={columns}
                  data={pagination.items}
                  rowKey={(r) => r.id}
                  isLoading={query.isLoading}
                  emptyTitle="No categories found"
                  emptyDescription="Create a produce category to organize your catalogue."
                  className="rounded-none border-0 shadow-none"
                  tableClassName="min-w-0"
                />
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
              </Card>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={addOpen}
        onOpenChange={(nextOpen) => {
          if (!createMut.isPending) {
            setAddOpen(nextOpen);
          }
        }}
      >
        <DialogContent className="max-w-lg gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl">
          <DialogHeader className="border-b border-border px-6 py-4 pr-12">
            <DialogTitle className="text-[17px] font-extrabold text-foreground">
              Add Product Category
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Organize produce items for procurement, orders, and reporting.
            </DialogDescription>
          </DialogHeader>
          <form
            id="dlg-add-category-form"
            onSubmit={(e) => {
              e.preventDefault();
              createMut.mutate({ name, description: description || null });
            }}
            className="space-y-4 px-6 py-5"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="dlg-category-name"
                className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Category Name *
              </label>
              <Input
                id="dlg-category-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Exotic Vegetables"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="dlg-category-description"
                className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Description
              </label>
              <Input
                id="dlg-category-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional category description"
              />
            </div>
          </form>
          <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={createMut.isPending}
              onClick={() => setAddOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="dlg-add-category-form"
              disabled={createMut.isPending}
            >
              {createMut.isPending ? "Saving..." : "Create Category"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmCat)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setConfirmCat(null);
        }}
        title={confirmCat?.is_active ? "Deactivate Category" : "Activate Category"}
        description={
          confirmCat?.is_active
            ? `${confirmCat.name} will be marked inactive.`
            : `${confirmCat?.name ?? "This category"} will be marked active.`
        }
        variant={confirmCat?.is_active ? "destructive" : "default"}
        onConfirm={() => {
          if (confirmCat) {
            toggleMut.mutate(confirmCat);
            setConfirmCat(null);
          }
        }}
      />
    </>
  );
}
