"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CreditCard,
  MapPin,
  MoreVertical,
  Pencil,
  Plus,
  Sprout,
  Trash2,
  X,
} from "lucide-react";
import { Controller, useForm } from "react-hook-form";

import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/error-state";
import { Pagination, paginateRows } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { todayBusinessISO } from "@/lib/utils";
import {
  produceAvailabilitySchema,
  type ProduceAvailabilityFormValues,
} from "@/schemas/farmer";
import { farmersService } from "@/services/farmers.service";
import { productsService } from "@/services/products.service";
import type { FarmerUnit, ProduceAvailabilityItem } from "@/types/farmer";

const FARMER_UNITS: FarmerUnit[] = ["kg", "quintal", "piece", "crate"];

interface FarmerDetailDialogProps {
  farmerId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (farmerId: string) => void;
}

function formatPaymentMethod(method: string | null | undefined): string {
  if (!method) return "-";
  switch (method) {
    case "upi":
      return "UPI";
    case "bank_transfer":
      return "Bank Transfer";
    case "cash":
      return "Cash";
    default:
      return method.replace(/_/g, " ");
  }
}

export function FarmerDetailDialog({
  farmerId,
  open,
  onOpenChange,
  onEdit,
}: FarmerDetailDialogProps) {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [availOpen, setAvailOpen] = React.useState(false);
  const [editingAvail, setEditingAvail] = React.useState<ProduceAvailabilityItem | null>(
    null,
  );
  const [confirmToggle, setConfirmToggle] = React.useState(false);
  const [availPage, setAvailPage] = React.useState(1);
  const [availPageSize, setAvailPageSize] = React.useState(10);

  React.useEffect(() => {
    setAvailPage(1);
  }, [farmerId]);

  const detailQuery = useQuery({
    queryKey: ["admin-farmer-detail", farmerId],
    queryFn: () => farmersService.getDetail(farmerId!),
    enabled: Boolean(open && farmerId),
  });

  const productsQuery = useQuery({
    queryKey: ["products-catalog-active"],
    queryFn: () => productsService.list({ status: "active", page: 1, page_size: 100 }),
    enabled: Boolean(open && availOpen),
    staleTime: 30_000,
  });

  const catalogProducts = React.useMemo(
    () => productsQuery.data?.data ?? [],
    [productsQuery.data],
  );

  const availForm = useForm<ProduceAvailabilityFormValues>({
    resolver: zodResolver(produceAvailabilitySchema),
    defaultValues: {
      product_id: "",
      product_name: "",
      available_quantity: "",
      unit: "kg",
      expected_purchase_price: "",
      availability_date: todayBusinessISO(),
      notes: "",
    },
  });

  const refresh = () => {
    if (farmerId) {
      void queryClient.invalidateQueries({ queryKey: ["admin-farmer-detail", farmerId] });
    }
    void queryClient.invalidateQueries({ queryKey: ["admin-farmers"] });
    void queryClient.invalidateQueries({ queryKey: ["farmers-summary"] });
  };

  const toggleStatusMut = useMutation({
    mutationFn: () =>
      detailQuery.data?.status === "active"
        ? farmersService.deactivate(farmerId!)
        : farmersService.activate(farmerId!),
    onSuccess: (updated) => {
      setConfirmToggle(false);
      refresh();
      notify({
        title: `Farmer ${updated.status === "active" ? "activated" : "deactivated"}`,
        variant: updated.status === "active" ? "success" : "warning",
      });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const saveAvailMut = useMutation({
    mutationFn: (values: ProduceAvailabilityFormValues) => {
      const payload = {
        product_id: values.product_id,
        product_name: values.product_name,
        available_quantity: values.available_quantity,
        unit: values.unit,
        expected_purchase_price: values.expected_purchase_price,
        availability_date: values.availability_date,
        notes: values.notes || null,
      };
      return editingAvail
        ? farmersService.updateAvailability(farmerId!, editingAvail.id, payload)
        : farmersService.addAvailability(farmerId!, payload);
    },
    onSuccess: () => {
      setAvailOpen(false);
      setEditingAvail(null);
      availForm.reset();
      refresh();
      notify({ title: "Produce availability saved", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const deleteAvailMut = useMutation({
    mutationFn: (availId: string) =>
      farmersService.deleteAvailability(farmerId!, availId),
    onSuccess: () => {
      refresh();
      notify({ title: "Produce listing removed", variant: "success" });
    },
    onError: (err: Error) =>
      notify({
        title: "Failed to remove listing",
        description: err.message,
        variant: "destructive",
      }),
  });

  const openAddModal = () => {
    setEditingAvail(null);
    availForm.reset({
      product_id: "",
      product_name: "",
      available_quantity: "",
      unit: "kg",
      expected_purchase_price: "",
      availability_date: todayBusinessISO(),
      notes: "",
    });
    setAvailOpen(true);
  };

  const openEditModal = (item: ProduceAvailabilityItem) => {
    setEditingAvail(item);
    availForm.reset({
      product_id: item.product_id ?? "",
      product_name: item.product_name,
      available_quantity: String(item.available_quantity),
      unit: item.unit,
      expected_purchase_price: String(item.expected_purchase_price),
      availability_date: item.availability_date,
      notes: item.notes ?? "",
    });
    setAvailOpen(true);
  };

  const availColumns: DataTableColumn<ProduceAvailabilityItem>[] = [
    {
      key: "product",
      header: "Product",
      className: "w-[30%] whitespace-nowrap",
      render: (r) => <span className="font-medium text-foreground">{r.product_name}</span>,
    },
    {
      key: "qty",
      header: "Available Quantity",
      className: "w-[20%] whitespace-nowrap",
      render: (r) => (
        <span className="font-medium tabular-nums text-foreground">
          {r.available_quantity} {r.unit}
        </span>
      ),
    },
    {
      key: "price",
      header: "Expected Purchase Price",
      className: "w-[22%] whitespace-nowrap",
      render: (r) => (
        <span className="font-medium tabular-nums text-foreground">
          ₹{r.expected_purchase_price}
        </span>
      ),
    },
    {
      key: "date",
      header: "Availability Date",
      className: "w-[18%] whitespace-nowrap",
      render: (r) => (
        <span className="tabular-nums text-muted-foreground">{r.availability_date}</span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "w-[10%] whitespace-nowrap text-center",
      render: (r) =>
        hasPermission("farmers.update") ? (
          <div className="flex justify-center">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-lg"
                  aria-label={`Actions for ${r.product_name}`}
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuItem
                  onSelect={() => openEditModal(r)}
                  className="cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => deleteAvailMut.mutate(r.id)}
                  className="cursor-pointer text-destructive focus:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null,
    },
  ];

  const farmer = detailQuery.data;
  const availPagination = React.useMemo(
    () => paginateRows(farmer?.produce_availabilities ?? [], availPage, availPageSize),
    [farmer?.produce_availabilities, availPage, availPageSize],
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
                  {farmer ? `${farmer.full_name} (${farmer.farmer_code})` : "Farmer Details"}
                </DialogTitle>
                {farmer ? (
                  <StatusBadge
                    variant={farmer.status === "active" ? "success" : "destructive"}
                    className="capitalize"
                  >
                    {farmer.status}
                  </StatusBadge>
                ) : null}
              </div>
              <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
                {farmer
                  ? `${farmer.village}, ${farmer.district} · ${farmer.mobile_number}`
                  : "Loading farmer profile..."}
              </DialogDescription>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {farmer && hasPermission("farmers.update") ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onOpenChange(false);
                      onEdit(farmer.id);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Farmer
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={farmer.status === "active" ? "destructive" : "default"}
                    onClick={() => setConfirmToggle(true)}
                  >
                    {farmer.status === "active" ? "Deactivate" : "Activate"}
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

          <div className="max-h-[76vh] overflow-y-auto bg-background/50 p-5 space-y-5">
            {detailQuery.isLoading ? (
              <div className="space-y-5">
                <div className="grid gap-5 lg:grid-cols-2">
                  <Skeleton className="h-44 w-full rounded-2xl" />
                  <Skeleton className="h-44 w-full rounded-2xl" />
                </div>
                <Skeleton className="h-52 w-full rounded-2xl" />
              </div>
            ) : detailQuery.isError ? (
              <ErrorState
                message={detailQuery.error.message}
                onRetry={() => void detailQuery.refetch()}
              />
            ) : farmer ? (
              <>
                <div className="grid gap-5 lg:grid-cols-2">
                  <Card className="overflow-hidden rounded-2xl shadow-sm">
                    <CardHeader className="border-b border-border px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <MapPin className="h-4 w-4" />
                        </span>
                        <div>
                          <CardTitle className="text-[14px] font-bold text-foreground">
                            Contact &amp; Pickup
                          </CardTitle>
                          <CardDescription className="text-[11px]">
                            Communication preferences and farm pickup address.
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="p-5">
                      <dl className="grid grid-cols-2 gap-4 text-[13px]">
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Mobile
                          </dt>
                          <dd className="font-medium tabular-nums text-foreground">
                            {farmer.mobile_number}
                          </dd>
                        </div>
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Alternate Mobile
                          </dt>
                          <dd className="font-medium tabular-nums text-foreground">
                            {farmer.alternate_mobile_number ?? "-"}
                          </dd>
                        </div>
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Communication
                          </dt>
                          <dd className="font-medium text-foreground">
                            {farmer.preferred_communication === "whatsapp"
                              ? "WhatsApp"
                              : "Phone Call"}
                          </dd>
                        </div>
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Language
                          </dt>
                          <dd className="font-medium text-foreground">
                            {farmer.preferred_language === "hi" ? "Hindi" : "English"}
                          </dd>
                        </div>
                        <div className="col-span-2 space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Pickup Address
                          </dt>
                          <dd className="font-medium text-foreground">
                            {farmer.pickup_address}
                          </dd>
                        </div>
                        {farmer.notes ? (
                          <div className="col-span-2 space-y-0.5">
                            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Notes
                            </dt>
                            <dd className="font-medium text-foreground">{farmer.notes}</dd>
                          </div>
                        ) : null}
                      </dl>
                    </CardContent>
                  </Card>

                  <Card className="overflow-hidden rounded-2xl shadow-sm">
                    <CardHeader className="border-b border-border px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <CreditCard className="h-4 w-4" />
                        </span>
                        <div>
                          <CardTitle className="text-[14px] font-bold text-foreground">
                            Payment Details
                          </CardTitle>
                          <CardDescription className="text-[11px]">
                            Bank accounts are masked without finance.read permission.
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="p-5">
                      {farmer.payment_detail ? (
                        <dl className="grid grid-cols-2 gap-4 text-[13px]">
                          <div className="space-y-0.5">
                            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Preferred Method
                            </dt>
                            <dd className="font-medium text-foreground">
                              {formatPaymentMethod(
                                farmer.payment_detail.preferred_payment_method,
                              )}
                            </dd>
                          </div>
                          <div className="space-y-0.5">
                            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Account Holder
                            </dt>
                            <dd className="font-medium text-foreground">
                              {farmer.payment_detail.account_holder_name ?? "-"}
                            </dd>
                          </div>
                          <div className="space-y-0.5">
                            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Bank Account
                            </dt>
                            <dd className="font-medium tabular-nums text-foreground">
                              {farmer.payment_detail.bank_account_number ??
                                farmer.payment_detail.bank_account_number_masked ??
                                "-"}
                            </dd>
                          </div>
                          <div className="space-y-0.5">
                            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              IFSC Code
                            </dt>
                            <dd className="font-medium tabular-nums text-foreground">
                              {farmer.payment_detail.ifsc_code ?? "Protected"}
                            </dd>
                          </div>
                          <div className="col-span-2 space-y-0.5">
                            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              UPI ID
                            </dt>
                            <dd className="font-medium text-foreground">
                              {farmer.payment_detail.upi_id ?? "-"}
                            </dd>
                          </div>
                        </dl>
                      ) : (
                        <p className="text-[13px] text-muted-foreground">
                          No payment details recorded yet.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </div>

                <Card className="overflow-hidden rounded-2xl shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Sprout className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-[14px] font-bold text-foreground">
                          Produce Availability
                        </h3>
                        <p className="text-[11px] text-muted-foreground">
                          Current produce quantities and expected purchase prices.
                        </p>
                      </div>
                    </div>
                    {hasPermission("farmers.update") ? (
                      <Button size="sm" onClick={openAddModal}>
                        <Plus className="h-3.5 w-3.5" />
                        Add Produce
                      </Button>
                    ) : null}
                  </div>
                  <DataTable
                    columns={availColumns}
                    data={availPagination.items}
                    rowKey={(r) => r.id}
                    emptyTitle="No produce availability recorded"
                    emptyDescription="Add available produce items for this farmer."
                    className="rounded-none border-0 shadow-none"
                    tableClassName="min-w-0"
                  />
                  <Pagination
                    page={availPagination.page}
                    totalPages={availPagination.totalPages}
                    totalItems={availPagination.totalItems}
                    pageSize={availPageSize}
                    onPageChange={setAvailPage}
                    onPageSizeChange={(nextSize) => {
                      setAvailPageSize(nextSize);
                      setAvailPage(1);
                    }}
                  />
                </Card>
              </>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={availOpen} onOpenChange={setAvailOpen}>
        <DialogContent
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="max-w-lg gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
        >
          <DialogHeader className="border-b border-border px-6 py-4 pr-12">
            <DialogTitle className="text-[17px] font-extrabold text-foreground">
              {editingAvail ? "Update Produce Availability" : "Record Produce Availability"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Specify produce item, quantity, unit, expected purchase price, and date.
            </DialogDescription>
          </DialogHeader>

          <form
            id="farmer-dialog-avail-form"
            onSubmit={availForm.handleSubmit((v) => saveAvailMut.mutate(v))}
            className="space-y-4 px-6 py-5"
            noValidate
          >
            <div className="space-y-1.5">
              <label
                htmlFor="dlg-avail-product"
                className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Product *
              </label>
              <Controller
                control={availForm.control}
                name="product_id"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(val) => {
                      field.onChange(val);
                      const selected = catalogProducts.find((p) => p.id === val);
                      if (selected) {
                        availForm.setValue("product_name", selected.name, {
                          shouldValidate: true,
                        });
                        if (FARMER_UNITS.includes(selected.base_unit as FarmerUnit)) {
                          availForm.setValue("unit", selected.base_unit as FarmerUnit, {
                            shouldValidate: true,
                          });
                        }
                      }
                    }}
                  >
                    <SelectTrigger id="dlg-avail-product" ref={field.ref}>
                      <SelectValue
                        placeholder={
                          productsQuery.isLoading
                            ? "Loading products..."
                            : "Select product from catalog"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent className="max-h-64 w-[var(--radix-select-trigger-width)]">
                      {catalogProducts.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-muted-foreground">
                          {productsQuery.isLoading
                            ? "Loading catalog..."
                            : "No active products in catalog."}
                        </div>
                      ) : (
                        catalogProducts.map((product) => (
                          <SelectItem key={product.id} value={product.id}>
                            {product.name}
                            {product.hindi_name ? ` (${product.hindi_name})` : ""}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                )}
              />
              {availForm.formState.errors.product_id ? (
                <p className="text-xs text-destructive">
                  {availForm.formState.errors.product_id.message}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="dlg-avail-qty"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Quantity *
                </label>
                <Input
                  id="dlg-avail-qty"
                  type="number"
                  step="0.001"
                  placeholder="250"
                  className="tabular-nums"
                  {...availForm.register("available_quantity")}
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="dlg-avail-unit"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Unit *
                </label>
                <Controller
                  control={availForm.control}
                  name="unit"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="dlg-avail-unit" ref={field.ref}>
                        <SelectValue placeholder="Select unit" />
                      </SelectTrigger>
                      <SelectContent className="w-[var(--radix-select-trigger-width)]">
                        <SelectItem value="kg">kg</SelectItem>
                        <SelectItem value="quintal">quintal</SelectItem>
                        <SelectItem value="piece">piece</SelectItem>
                        <SelectItem value="crate">crate</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="dlg-avail-price"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Expected Price (INR) *
                </label>
                <Input
                  id="dlg-avail-price"
                  type="number"
                  step="0.01"
                  placeholder="22.50"
                  className="tabular-nums"
                  {...availForm.register("expected_purchase_price")}
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="dlg-avail-date"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Availability Date *
                </label>
                <Input
                  id="dlg-avail-date"
                  type="date"
                  className="tabular-nums"
                  {...availForm.register("availability_date")}
                />
              </div>
            </div>
          </form>

          <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={saveAvailMut.isPending}
              onClick={() => setAvailOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="farmer-dialog-avail-form"
              disabled={saveAvailMut.isPending}
            >
              {saveAvailMut.isPending ? "Saving..." : "Save Availability"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmToggle}
        onOpenChange={setConfirmToggle}
        title={farmer?.status === "active" ? "Deactivate Farmer" : "Activate Farmer"}
        description={
          farmer?.status === "active"
            ? "Inactive farmers will be excluded from active procurement workflows."
            : "This farmer will be marked active for procurement."
        }
        variant={farmer?.status === "active" ? "destructive" : "default"}
        onConfirm={() => toggleStatusMut.mutate()}
      />
    </>
  );
}
