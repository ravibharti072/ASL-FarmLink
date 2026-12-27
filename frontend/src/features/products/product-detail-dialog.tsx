"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IndianRupee, Package, Pencil, Plus, Trash2, X } from "lucide-react";
import { useForm } from "react-hook-form";

import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/error-state";
import { Pagination, paginateRows } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { todayBusinessISO } from "@/lib/utils";
import {
  productPriceSchema,
  type ProductPriceFormValues,
} from "@/schemas/product";
import { productsService } from "@/services/products.service";
import type { ProductPriceItem } from "@/types/product";

interface ProductDetailDialogProps {
  productId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (productId: string) => void;
}

export function ProductDetailDialog({
  productId,
  open,
  onOpenChange,
  onEdit,
}: ProductDetailDialogProps) {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [priceOpen, setPriceOpen] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [pricePage, setPricePage] = React.useState(1);
  const [pricePageSize, setPricePageSize] = React.useState(10);

  React.useEffect(() => {
    setPricePage(1);
  }, [productId]);

  const detailQuery = useQuery({
    queryKey: ["admin-product-detail", productId],
    queryFn: () => productsService.getDetail(productId!),
    enabled: Boolean(open && productId),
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
    if (productId) {
      void queryClient.invalidateQueries({ queryKey: ["admin-product-detail", productId] });
    }
    void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    void queryClient.invalidateQueries({ queryKey: ["products-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-order-products"] });
  };

  const addPriceMut = useMutation({
    mutationFn: (v: ProductPriceFormValues) =>
      productsService.addPrice(productId!, {
        farmer_purchase_price: v.farmer_purchase_price,
        customer_selling_price: v.customer_selling_price,
        reference_mandi_price: v.reference_mandi_price || null,
        effective_date: v.effective_date,
      }),
    onSuccess: () => {
      setPriceOpen(false);
      priceForm.reset({
        farmer_purchase_price: "",
        customer_selling_price: "",
        reference_mandi_price: "",
        effective_date: todayBusinessISO(),
      });
      refresh();
      notify({ title: "Product price updated", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const deleteMut = useMutation({
    mutationFn: () => productsService.delete(productId!),
    onSuccess: () => {
      setConfirmDelete(false);
      onOpenChange(false);
      refresh();
      notify({ title: "Product deleted", variant: "success" });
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

  const canSeeInternalPrice =
    hasPermission("pricing.read") || hasPermission("procurement.read");

  const priceColumns: DataTableColumn<ProductPriceItem>[] = [
    {
      key: "date",
      header: "Effective Date",
      className: canSeeInternalPrice ? "w-[30%] whitespace-nowrap" : "w-[55%] whitespace-nowrap",
      render: (r) => (
        <div className="flex items-center gap-2">
          <span className="font-medium tabular-nums text-foreground">{r.effective_date}</span>
          {r.is_current ? <StatusBadge variant="success">Current</StatusBadge> : null}
        </div>
      ),
    },
    ...(canSeeInternalPrice
      ? [
          {
            key: "purchase",
            header: "Farmer Purchase",
            className: "w-[24%] whitespace-nowrap",
            render: (r: ProductPriceItem) => (
              <span className="font-medium tabular-nums text-foreground">
                {r.farmer_purchase_price !== null ? `₹${r.farmer_purchase_price}` : "-"}
              </span>
            ),
          },
        ]
      : []),
    {
      key: "selling",
      header: "Customer Selling",
      className: canSeeInternalPrice ? "w-[24%] whitespace-nowrap" : "w-[45%] whitespace-nowrap",
      render: (r) => (
        <span className="font-medium tabular-nums text-foreground">
          ₹{r.customer_selling_price}
        </span>
      ),
    },
    ...(canSeeInternalPrice
      ? [
          {
            key: "mandi",
            header: "Ref. Mandi",
            className: "w-[22%] whitespace-nowrap",
            render: (r: ProductPriceItem) => (
              <span className="tabular-nums text-muted-foreground">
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
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          hideCloseButton
          className="max-w-4xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
        >
          <DialogHeader className="flex flex-col gap-3 border-b border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <DialogTitle className="text-[18px] font-extrabold text-foreground">
                  {product ? `${product.name} (${product.product_code})` : "Product Details"}
                </DialogTitle>
                {product ? (
                  <StatusBadge
                    variant={product.status === "active" ? "success" : "destructive"}
                    className="capitalize"
                  >
                    {product.status}
                  </StatusBadge>
                ) : null}
              </div>
              <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
                {product
                  ? `${product.hindi_name} · ${product.category_name} · Base Unit: ${product.base_unit}`
                  : "Loading product specification..."}
              </DialogDescription>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {product && hasPermission("products.manage") ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onOpenChange(false);
                      onEdit(product.id);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Product
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </>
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

          <div className="max-h-[76vh] space-y-5 overflow-y-auto bg-background/50 p-5">
            {detailQuery.isLoading ? (
              <div className="space-y-5">
                <Skeleton className="h-40 w-full rounded-2xl" />
                <Skeleton className="h-52 w-full rounded-2xl" />
              </div>
            ) : detailQuery.isError ? (
              <ErrorState
                message={detailQuery.error.message}
                onRetry={() => void detailQuery.refetch()}
              />
            ) : product ? (
              <>
                <Card className="overflow-hidden rounded-2xl shadow-sm">
                  <CardHeader className="border-b border-border px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Package className="h-4 w-4" />
                      </span>
                      <div>
                        <CardTitle className="text-[14px] font-bold text-foreground">
                          Product Specification
                        </CardTitle>
                        <CardDescription className="text-[11px]">
                          Standardized catalogue details and unit conversion factors.
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-5">
                    <dl className="grid gap-4 text-[13px] sm:grid-cols-3">
                      <div className="space-y-0.5">
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Category
                        </dt>
                        <dd className="font-medium text-foreground">{product.category_name}</dd>
                      </div>
                      <div className="space-y-0.5">
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Base Unit
                        </dt>
                        <dd className="font-medium text-foreground">{product.base_unit}</dd>
                      </div>
                      <div className="space-y-0.5">
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Alternative Names
                        </dt>
                        <dd className="font-medium text-foreground">
                          {product.alternative_names.length > 0
                            ? product.alternative_names.join(", ")
                            : "-"}
                        </dd>
                      </div>
                      <div className="space-y-0.5">
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Crate Conversion
                        </dt>
                        <dd className="font-medium tabular-nums text-foreground">
                          {product.crate_to_base_factor
                            ? `1 crate = ${product.crate_to_base_factor} ${product.base_unit}`
                            : "Not configured"}
                        </dd>
                      </div>
                      <div className="space-y-0.5">
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Bunch Conversion
                        </dt>
                        <dd className="font-medium tabular-nums text-foreground">
                          {product.bunch_to_base_factor
                            ? `1 bunch = ${product.bunch_to_base_factor} ${product.base_unit}`
                            : "Not configured"}
                        </dd>
                      </div>
                      {product.description ? (
                        <div className="space-y-0.5 sm:col-span-3">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Description
                          </dt>
                          <dd className="font-medium text-foreground">{product.description}</dd>
                        </div>
                      ) : null}
                    </dl>
                  </CardContent>
                </Card>

                <Card className="overflow-hidden rounded-2xl shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <IndianRupee className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-[14px] font-bold text-foreground">
                          Basic Pricing &amp; Price History
                        </h3>
                        <p className="text-[11px] text-muted-foreground">
                          Prices per base unit (INR). Farmer purchase prices are hidden from
                          customers.
                        </p>
                      </div>
                    </div>
                    {hasPermission("pricing.manage") ? (
                      <Button size="sm" onClick={() => setPriceOpen(true)}>
                        <Plus className="h-3.5 w-3.5" />
                        Set New Price
                      </Button>
                    ) : null}
                  </div>
                  <DataTable
                    columns={priceColumns}
                    data={pricePagination.items}
                    rowKey={(r) => r.id}
                    emptyTitle="No pricing configured yet"
                    emptyDescription="Set initial farmer purchase and customer selling prices."
                    className="rounded-none border-0 shadow-none"
                    tableClassName="min-w-0"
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
                </Card>
              </>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={priceOpen} onOpenChange={setPriceOpen}>
        <DialogContent className="max-w-lg gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl">
          <DialogHeader className="border-b border-border px-6 py-4 pr-12">
            <DialogTitle className="text-[17px] font-extrabold text-foreground">
              Set Product Price
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Records a new effective price entry and preserves historical rates.
            </DialogDescription>
          </DialogHeader>
          <form
            id="product-dialog-price-form"
            onSubmit={priceForm.handleSubmit((v) => addPriceMut.mutate(v))}
            className="space-y-4 px-6 py-5"
            noValidate
          >
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="dlg-price-purchase"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Farmer Purchase Price (₹) *
                </label>
                <Input
                  id="dlg-price-purchase"
                  type="number"
                  step="0.01"
                  className="tabular-nums"
                  {...priceForm.register("farmer_purchase_price")}
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="dlg-price-selling"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Customer Selling Price (₹) *
                </label>
                <Input
                  id="dlg-price-selling"
                  type="number"
                  step="0.01"
                  className="tabular-nums"
                  {...priceForm.register("customer_selling_price")}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="dlg-price-mandi"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Reference Mandi Price (₹)
                </label>
                <Input
                  id="dlg-price-mandi"
                  type="number"
                  step="0.01"
                  className="tabular-nums"
                  {...priceForm.register("reference_mandi_price")}
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="dlg-price-date"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Effective Date *
                </label>
                <Input
                  id="dlg-price-date"
                  type="date"
                  className="tabular-nums"
                  {...priceForm.register("effective_date")}
                />
              </div>
            </div>
          </form>
          <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={addPriceMut.isPending}
              onClick={() => setPriceOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="product-dialog-price-form"
              disabled={addPriceMut.isPending}
            >
              {addPriceMut.isPending ? "Saving..." : "Save Price"}
            </Button>
          </DialogFooter>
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
    </>
  );
}
