"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Save, Trash2, X } from "lucide-react";

import { ErrorState } from "@/components/shared/error-state";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { ordersService } from "@/services/orders.service";
import { productsService } from "@/services/products.service";
import type { OrderPaymentMethod } from "@/types/order";

const EDIT_ORDER_FORM_ID = "edit-pending-order-modal-form";

interface EditOrderDialogProps {
  orderId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function toScaledBigInt(raw: string, decimals: number): bigint {
  const cleaned = String(raw ?? "0").trim().replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return BigInt(0);
  const negative = cleaned.startsWith("-");
  const abs = negative ? cleaned.slice(1) : cleaned;
  const [whole = "0", frac = ""] = abs.split(".");
  const scaled =
    BigInt(whole) * BigInt(10 ** decimals) + BigInt(frac.padEnd(decimals, "0").slice(0, decimals));
  return negative ? -scaled : scaled;
}

function formatPaise(paise: bigint): string {
  const negative = paise < BigInt(0);
  const abs = negative ? -paise : paise;
  const rupees = abs / BigInt(100);
  const cents = String(abs % BigInt(100)).padStart(2, "0");
  return `${negative ? "-" : ""}${rupees.toString()}.${cents}`;
}

export function EditOrderDialog({ orderId, open, onOpenChange }: EditOrderDialogProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const orderQuery = useQuery({
    queryKey: ["admin-order-edit", orderId],
    queryFn: () => ordersService.getOrder(orderId!),
    enabled: Boolean(open && orderId),
  });

  const productsQuery = useQuery({
    queryKey: ["admin-order-edit-products"],
    queryFn: () => productsService.list({ status: "active", page_size: 100 }),
    enabled: open,
    staleTime: 30_000,
  });

  const products = React.useMemo(
    () => (productsQuery.data?.data ?? []).filter((p) => p.current_selling_price !== null),
    [productsQuery.data],
  );

  const productById = React.useMemo(() => {
    const map = new Map<string, (typeof products)[number]>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const [deliveryDate, setDeliveryDate] = React.useState("");
  const [deliveryTime, setDeliveryTime] = React.useState("");
  const [deliveryAddress, setDeliveryAddress] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState<OrderPaymentMethod>("cash");
  const [discountAmount, setDiscountAmount] = React.useState("0.00");
  const [deliveryCharges, setDeliveryCharges] = React.useState("0.00");
  const [notes, setNotes] = React.useState("");
  const [lines, setLines] = React.useState<{ product_id: string; quantity: string }[]>([]);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    const o = orderQuery.data;
    if (!o || !open) return;
    setDeliveryDate(o.requested_delivery_date);
    setDeliveryTime(o.requested_delivery_time ?? "");
    setDeliveryAddress(o.delivery_address);
    setPaymentMethod(o.payment_method);
    setDiscountAmount(o.discount_amount);
    setDeliveryCharges(o.delivery_charges);
    setNotes(o.customer_notes ?? "");
    setLines(o.items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })));
    setErrorMsg(null);
  }, [orderQuery.data, open]);

  const computed = React.useMemo(() => {
    let subtotalPaise = BigInt(0);
    const lineTotalsPaise: bigint[] = [];
    let validItemCount = 0;

    for (const line of lines) {
      const product = productById.get(line.product_id);
      const qtyMilli = toScaledBigInt(line.quantity, 3);
      const pricePaise = product?.current_selling_price
        ? toScaledBigInt(product.current_selling_price, 2)
        : BigInt(0);

      if (product && qtyMilli > BigInt(0)) {
        const total = (pricePaise * qtyMilli + BigInt(500)) / BigInt(1000);
        lineTotalsPaise.push(total);
        subtotalPaise += total;
        validItemCount += 1;
      } else {
        lineTotalsPaise.push(BigInt(0));
      }
    }

    const discountPaise = toScaledBigInt(discountAmount, 2);
    const deliveryPaise = toScaledBigInt(deliveryCharges, 2);
    const grandTotalPaise = subtotalPaise + deliveryPaise - discountPaise;

    return {
      lineTotalsPaise,
      validItemCount,
      subtotalPaise,
      discountPaise,
      deliveryPaise,
      grandTotalPaise: grandTotalPaise < BigInt(0) ? BigInt(0) : grandTotalPaise,
    };
  }, [lines, productById, discountAmount, deliveryCharges]);

  const updateMutation = useMutation({
    mutationFn: () =>
      ordersService.updatePendingOrder(orderId!, {
        items: lines.filter((l) => l.product_id && toScaledBigInt(l.quantity, 3) > BigInt(0)),
        requested_delivery_date: deliveryDate,
        requested_delivery_time: deliveryTime || null,
        delivery_address: deliveryAddress,
        payment_method: paymentMethod,
        discount_amount: discountAmount || "0.00",
        delivery_charges: deliveryCharges || "0.00",
        customer_notes: notes || null,
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-order-detail", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["admin-order-edit", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      notify({
        title: "Order updated",
        description: `${updated.order_number} changes saved.`,
        variant: "success",
      });
      onOpenChange(false);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
      notify({
        title: "Failed to update order",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    updateMutation.mutate();
  };

  const order = orderQuery.data;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!updateMutation.isPending) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent
        hideCloseButton
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="max-w-3xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
      >
        <DialogHeader className="flex flex-row items-center justify-between gap-3 border-b border-border px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-[17px] font-extrabold text-foreground">
                {order ? `Edit Pending Order ${order.order_number}` : "Edit Pending Order"}
              </DialogTitle>
              {order ? (
                <StatusBadge
                  variant={order.status === "pending" ? "warning" : "neutral"}
                  className="capitalize"
                >
                  {order.status}
                </StatusBadge>
              ) : null}
            </div>
            <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
              {order
                ? `${order.customer_name} · ${order.customer_code}`
                : "Update delivery details, charges, and items before confirmation."}
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={updateMutation.isPending}
              aria-label="Close dialog"
              className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          </DialogClose>
        </DialogHeader>

        <div className="max-h-[70vh] overflow-y-auto px-6 py-5">
          {orderQuery.isLoading ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Skeleton className="h-10 w-full rounded-lg" />
                <Skeleton className="h-10 w-full rounded-lg" />
              </div>
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-32 w-full rounded-xl" />
            </div>
          ) : orderQuery.isError ? (
            <ErrorState
              message={orderQuery.error.message}
              onRetry={() => void orderQuery.refetch()}
            />
          ) : order && order.status !== "pending" ? (
            <div className="py-10 text-center text-sm text-destructive">
              Only pending orders can be edited.
            </div>
          ) : (
            <form id={EDIT_ORDER_FORM_ID} onSubmit={handleSubmit} className="space-y-5">
              {errorMsg ? (
                <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
                  {errorMsg}
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Delivery Date</label>
                  <Input
                    type="date"
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Delivery Window</label>
                  <Input
                    value={deliveryTime}
                    onChange={(e) => setDeliveryTime(e.target.value)}
                    placeholder="e.g. 06:30 - 08:00 AM"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-semibold text-foreground">Delivery Address</label>
                  <Input
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Discount (₹)</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Delivery Charges (₹)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={deliveryCharges}
                    onChange={(e) => setDeliveryCharges(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as OrderPaymentMethod)}
                    className="flex h-9 w-full rounded-lg border border-input bg-card px-3 py-1.5 text-[13px] font-medium text-foreground focus:border-secondary focus:outline-none focus:ring-2 focus:ring-secondary/15"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Notes</label>
                  <Input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional instructions..."
                  />
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-border">
                <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-2.5">
                  <span className="text-xs font-semibold text-foreground">
                    Order Items ({computed.validItemCount})
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => setLines([...lines, { product_id: "", quantity: "1" }])}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Row
                  </Button>
                </div>
                <div className="divide-y">
                  {lines.map((line, idx) => {
                    const lineTotal = computed.lineTotalsPaise[idx] ?? BigInt(0);
                    return (
                      <div
                        key={idx}
                        className="grid items-center gap-2.5 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_105px_95px_36px]"
                      >
                        <select
                          value={line.product_id}
                          onChange={(e) =>
                            setLines(
                              lines.map((item, i) =>
                                i === idx ? { ...item, product_id: e.target.value } : item,
                              ),
                            )
                          }
                          className="flex h-9 w-full rounded-lg border border-input bg-card px-3 py-1.5 text-[13px] font-medium text-foreground focus:border-secondary focus:outline-none focus:ring-2 focus:ring-secondary/15"
                        >
                          <option value="">Select product...</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.hindi_name}) — ₹{p.current_selling_price}/{p.base_unit}
                            </option>
                          ))}
                        </select>
                        <Input
                          type="number"
                          step="0.5"
                          min="0.1"
                          value={line.quantity}
                          onChange={(e) =>
                            setLines(
                              lines.map((item, i) =>
                                i === idx ? { ...item, quantity: e.target.value } : item,
                              ),
                            )
                          }
                          className="h-9 tabular-nums"
                        />
                        <p className="text-right text-[13px] font-semibold tabular-nums text-foreground">
                          ₹{formatPaise(lineTotal)}
                        </p>
                        <div className="flex justify-end">
                          {lines.length > 1 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                              aria-label="Remove item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/25 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                  <span>
                    Subtotal:{" "}
                    <strong className="tabular-nums text-foreground">
                      ₹{formatPaise(computed.subtotalPaise)}
                    </strong>
                  </span>
                  <span>
                    Delivery:{" "}
                    <strong className="tabular-nums text-foreground">
                      +₹{formatPaise(computed.deliveryPaise)}
                    </strong>
                  </span>
                  <span>
                    Discount:{" "}
                    <strong className="tabular-nums text-success">
                      −₹{formatPaise(computed.discountPaise)}
                    </strong>
                  </span>
                </div>
                <div className="text-sm font-extrabold tabular-nums text-foreground">
                  Total: ₹{formatPaise(computed.grandTotalPaise)}
                </div>
              </div>
            </form>
          )}
        </div>

        <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={updateMutation.isPending}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          {order && order.status === "pending" ? (
            <Button
              type="submit"
              form={EDIT_ORDER_FORM_ID}
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Save Changes
                </>
              )}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
