"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, IndianRupee, Package, Pencil, Plus, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination, paginateRows } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  productPriceSchema,
  type ProductPriceFormValues,
} from "@/schemas/product";
import { productsService } from "@/services/products.service";
import { todayBusinessISO } from "@/lib/utils";
import type { ProductPriceItem } from "@/types/product";

export default function ProductDetailPage() {
  const params = useParams<{ id: string }>();
  const productId = params.id;
  const router = useRouter();
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [priceOpen, setPriceOpen] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [pricePage, setPricePage] = React.useState(1);
  const [pricePageSize, setPricePageSize] = React.useState(10);

  const detailQuery = useQuery({
    queryKey: ["admin-product-detail", productId],
    queryFn: () => productsService.getDetail(productId),
  });

  const priceForm = useForm<ProductPriceFormValues>({
    resolver: zodResolver(productPriceSchema),
    defaultValues: {
      farmer_purchase_price: "",
      customer_selling_price: "",
      reference_mandi_price: "",
      effective_date: todayBusinessISO(),
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-product-detail", productId] });
    void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
  };

  const addPriceMut = useMutation({
    mutationFn: (v: ProductPriceFormValues) =>
      productsService.addPrice(productId, {
        farmer_purchase_price: v.farmer_purchase_price,
        customer_selling_price: v.customer_selling_price,
        reference_mandi_price: v.reference_mandi_price || null,
        effective_date: v.effective_date,
      }),
    onSuccess: () => {
      setPriceOpen(false);
      priceForm.reset();
      refresh();
      notify({ title: "Product price updated", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const deleteMut = useMutation({
    mutationFn: () => productsService.delete(productId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
      notify({ title: "Product deleted", variant: "success" });
      router.push("/admin/products");
    },
    onError: (err: Error) => {
      setConfirmDelete(false);
      notify({
        title: "Cannot delete product",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const canSeeInternalPrice = hasPermission("pricing.read") || hasPermission("procurement.read");

  const priceColumns: DataTableColumn<ProductPriceItem>[] = [
    {
      key: "date",
      header: "Effective Date",
      render: (r) => (
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium">{r.effective_date}</span>
          {r.is_current ? <StatusBadge variant="success">Current</StatusBadge> : null}
        </div>
      ),
    },
    ...(canSeeInternalPrice
      ? [
          {
            key: "purchase",
            header: "Farmer Purchase",
            render: (r: ProductPriceItem) => (
              <span className="text-xs font-medium">
                {r.farmer_purchase_price !== null ? `₹${r.farmer_purchase_price}` : "-"}
              </span>
            ),
          },
        ]
      : []),
    {
      key: "selling",
      header: "Customer Selling",
      render: (r) => <span className="text-xs font-medium">₹{r.customer_selling_price}</span>,
    },
    ...(canSeeInternalPrice
      ? [
          {
            key: "mandi",
            header: "Ref. Mandi",
            render: (r: ProductPriceItem) => (
              <span className="text-xs text-muted-foreground">
                {r.reference_mandi_price !== null ? `₹${r.reference_mandi_price}` : "-"}
              </span>
            ),
          },
        ]
      : []),
  ];

  const product = detailQuery.data;
  const pricePagination = React.useMemo(
    () => paginateRows(product?.price_history ?? [], pricePage, pricePageSize),
    [product?.price_history, pricePage, pricePageSize],
  );

  return (
    <RouteGuard
      requiredPermissions={["products.read"]}
      allowedCategories={["platform_admin", "internal_staff"]}
    >
      <AppShell>
        <PageHeader
          title={
            product
              ? `${product.name} (${product.hindi_name}) · ${product.product_code}`
              : "Product Details"
          }
          description={
            product
              ? `${product.category_name} · Base Unit: ${product.base_unit}`
              : "Loading..."
          }
          badge={
            product ? (
              <StatusBadge variant={product.status === "active" ? "success" : "destructive"}>
                {product.status}
              </StatusBadge>
            ) : null
          }
          actions={
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/products">
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Link>
              </Button>
              {product && hasPermission("products.manage") ? (
                <>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/admin/products/${product.id}/edit`}>
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Link>
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </>
              ) : null}
            </div>
          }
        />

        {detailQuery.isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : detailQuery.isError ? (
          <ErrorState
            message={detailQuery.error.message}
            onRetry={() => void detailQuery.refetch()}
          />
        ) : product ? (
          <div className="space-y-6">
            <DashboardCard title="Product Specification" icon={<Package className="h-4 w-4" />}>
              <dl className="grid gap-3 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-muted-foreground">Category</dt>
                  <dd className="font-medium">{product.category_name}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Base Unit</dt>
                  <dd className="font-medium">{product.base_unit}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Alternative Names</dt>
                  <dd className="font-medium">
                    {product.alternative_names.length > 0
                      ? product.alternative_names.join(", ")
                      : "-"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Crate Conversion</dt>
                  <dd className="font-medium">
                    {product.crate_to_base_factor
                      ? `1 crate = ${product.crate_to_base_factor} ${product.base_unit}`
                      : "Not configured"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Bunch Conversion</dt>
                  <dd className="font-medium">
                    {product.bunch_to_base_factor
                      ? `1 bunch = ${product.bunch_to_base_factor} ${product.base_unit}`
                      : "Not configured"}
                  </dd>
                </div>
                {product.description ? (
                  <div className="sm:col-span-3">
                    <dt className="text-muted-foreground">Description</dt>
                    <dd className="font-medium">{product.description}</dd>
                  </div>
                ) : null}
              </dl>
            </DashboardCard>

            <DashboardCard
              title="Basic Pricing & Price History"
              description="Prices per base unit (INR). Farmer purchase prices are hidden from customers."
              icon={<IndianRupee className="h-4 w-4" />}
              action={
                hasPermission("pricing.manage") ? (
                  <Button size="sm" onClick={() => setPriceOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    Set New Price
                  </Button>
                ) : null
              }
            >
              <div className="overflow-hidden rounded-xl border border-border">
                <DataTable
                  columns={priceColumns}
                  data={pricePagination.items}
                  rowKey={(r) => r.id}
                  emptyTitle="No pricing configured yet"
                  emptyDescription="Set initial farmer purchase and customer selling prices."
                  className="rounded-none border-0 shadow-none"
                />
                <Pagination
                  page={pricePagination.page}
                  totalPages={pricePagination.totalPages}
                  totalItems={pricePagination.totalItems}
                  pageSize={pricePageSize}
                  onPageChange={setPricePage}
                  onPageSizeChange={(nextSize) => {
                    setPricePageSize(nextSize);
                    setPricePage(1);
                  }}
                />
              </div>
            </DashboardCard>
          </div>
        ) : null}

        <Dialog open={priceOpen} onOpenChange={setPriceOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Set Product Price</DialogTitle>
              <DialogDescription>
                Records a new effective price entry and preserves historical rates.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={priceForm.handleSubmit((v) => addPriceMut.mutate(v))}
              className="space-y-3"
              noValidate
            >
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Farmer Purchase Price (₹) *</label>
                  <Input
                    type="number"
                    step="0.01"
                    {...priceForm.register("farmer_purchase_price")}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Customer Selling Price (₹) *</label>
                  <Input
                    type="number"
                    step="0.01"
                    {...priceForm.register("customer_selling_price")}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Reference Mandi Price (₹)</label>
                  <Input
                    type="number"
                    step="0.01"
                    {...priceForm.register("reference_mandi_price")}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Effective Date *</label>
                  <Input type="date" {...priceForm.register("effective_date")} />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setPriceOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={addPriceMut.isPending}>
                  {addPriceMut.isPending ? "Saving..." : "Save Price"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title="Delete Product"
          description="Products referenced by farmer availability or transactions cannot be deleted and should be deactivated instead."
          variant="destructive"
          onConfirm={() => deleteMut.mutate()}
        />
      </AppShell>
    </RouteGuard>
  );
}
