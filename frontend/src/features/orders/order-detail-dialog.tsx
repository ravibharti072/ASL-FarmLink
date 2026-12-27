"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Clock,
  FileText,
  IndianRupee,
  MapPin,
  Pencil,
  Printer,
  ShoppingCart,
  X,
} from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { ErrorState } from "@/components/shared/error-state";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { formatBusinessDateTime } from "@/lib/utils";
import { ordersService } from "@/services/orders.service";

interface OrderDetailDialogProps {
  orderId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit?: (orderId: string) => void;
}

function statusVariant(
  status: string,
): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (status === "delivered" || status === "confirmed") return "success";
  if (status === "cancelled") return "destructive";
  if (status === "pending") return "warning";
  return "default";
}

function nextOperationalAction(status: string) {
  const map: Record<
    string,
    { label: string; to: "confirmed" | "processing" | "packed" | "dispatched" | "delivered" }
  > = {
    pending: { label: "Confirm Order", to: "confirmed" },
    confirmed: { label: "Start Processing", to: "processing" },
    processing: { label: "Mark Packed", to: "packed" },
    packed: { label: "Mark Dispatched", to: "dispatched" },
    dispatched: { label: "Mark Delivered", to: "delivered" },
  };
  return map[status];
}

export function OrderDetailDialog({
  orderId,
  open,
  onOpenChange,
  onEdit,
}: OrderDetailDialogProps) {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const canUpdate = hasPermission("orders.update");
  const canManageFinance = hasPermission("finance.manage");

  const orderQuery = useQuery({
    queryKey: ["admin-order-detail", orderId],
    queryFn: () => ordersService.getOrder(orderId!),
    enabled: Boolean(open && orderId),
  });

  const transitionMut = useMutation({
    mutationFn: (to_status: "confirmed" | "processing" | "packed" | "dispatched" | "delivered") =>
      ordersService.transitionOrder(orderId!, { to_status }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-order-detail", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      notify({
        title: `Order marked ${updated.status}`,
        variant: "success",
      });
    },
    onError: (err: Error) =>
      notify({
        title: "Failed to update order",
        description: err.message,
        variant: "destructive",
      }),
  });

  const order = orderQuery.data;
  const nextAction = order ? nextOperationalAction(order.status) : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideCloseButton
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="max-w-4xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
      >
        <DialogHeader className="flex flex-col gap-3 border-b border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <DialogTitle className="font-mono text-[18px] font-extrabold text-foreground">
                {order ? order.order_number : "Order Details"}
              </DialogTitle>
              {order ? (
                <>
                  <StatusBadge variant={statusVariant(order.status)} className="capitalize">
                    {order.status}
                  </StatusBadge>
                  <StatusBadge variant="neutral" className="capitalize">
                    {order.payment_status.replaceAll("_", " ")}
                  </StatusBadge>
                </>
              ) : null}
            </div>
            <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
              {order
                ? `${order.customer_name} (${order.customer_code}) · Source: ${order.source.replaceAll("_", " ")}`
                : "Loading order details..."}
            </DialogDescription>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {order ? (
              <Button asChild type="button" variant="outline" size="sm">
                <Link href={`/admin/orders/${order.id}`}>
                  <Printer className="h-3.5 w-3.5" />
                  Full Page
                </Link>
              </Button>
            ) : null}
            {order && canUpdate && order.status === "pending" ? (
              onEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onEdit(order.id);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Order
                </Button>
              ) : (
                <Button asChild type="button" variant="outline" size="sm">
                  <Link href={`/admin/orders/${order.id}/edit`}>
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Order
                  </Link>
                </Button>
              )
            ) : null}
            {order && canManageFinance && order.status === "delivered" ? (
              <Button asChild type="button" size="sm">
                <Link href={`/admin/finance/invoices?order_id=${order.id}`}>
                  <FileText className="h-3.5 w-3.5" />
                  Generate Invoice
                </Link>
              </Button>
            ) : null}
            {order && canUpdate && nextAction ? (
              <Button
                type="button"
                size="sm"
                disabled={transitionMut.isPending}
                onClick={() => transitionMut.mutate(nextAction.to)}
              >
                {transitionMut.isPending ? "Updating..." : nextAction.label}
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

        <div className="max-h-[76vh] space-y-5 overflow-y-auto bg-background/50 p-5">
          {orderQuery.isLoading ? (
            <div className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-2">
                <Skeleton className="h-40 w-full rounded-2xl" />
                <Skeleton className="h-40 w-full rounded-2xl" />
              </div>
              <Skeleton className="h-52 w-full rounded-2xl" />
            </div>
          ) : orderQuery.isError ? (
            <ErrorState
              message={orderQuery.error.message}
              onRetry={() => void orderQuery.refetch()}
            />
          ) : order ? (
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
                          Delivery &amp; Customer Info
                        </CardTitle>
                        <CardDescription className="text-[11px]">
                          Customer contact and scheduled delivery details.
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2.5 px-5 py-4 text-xs">
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Customer</span>
                      <span className="font-semibold text-foreground">{order.customer_name}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Mobile</span>
                      <span className="font-mono text-foreground">{order.customer_mobile}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Delivery Date</span>
                      <span className="font-medium tabular-nums text-foreground">
                        {order.requested_delivery_date}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Delivery Window</span>
                      <span className="text-foreground">
                        {order.requested_delivery_time ?? "—"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Address</span>
                      <span className="max-w-[60%] text-right text-foreground">
                        {order.delivery_address}
                      </span>
                    </div>
                    {order.customer_notes ? (
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Notes</span>
                        <span className="max-w-[60%] text-right text-foreground">
                          {order.customer_notes}
                        </span>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                <Card className="overflow-hidden rounded-2xl shadow-sm">
                  <CardHeader className="border-b border-border px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary/10 text-secondary">
                        <IndianRupee className="h-4 w-4" />
                      </span>
                      <div>
                        <CardTitle className="text-[14px] font-bold text-foreground">
                          Payment Summary
                        </CardTitle>
                        <CardDescription className="text-[11px]">
                          Method, charges, and net payable order value.
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2.5 px-5 py-4 text-xs">
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Payment Method</span>
                      <span className="font-medium capitalize text-foreground">
                        {order.payment_method.replaceAll("_", " ")}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Items Subtotal</span>
                      <span className="tabular-nums text-foreground">₹{order.subtotal_amount}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Delivery Charges</span>
                      <span className="tabular-nums text-foreground">
                        +₹{order.delivery_charges}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Discount</span>
                      <span className="tabular-nums text-success">−₹{order.discount_amount}</span>
                    </div>
                    <div className="border-t border-border pt-2.5">
                      <div className="flex items-center justify-between text-sm font-extrabold text-foreground">
                        <span>Total Amount</span>
                        <span className="tabular-nums">₹{order.total_amount}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <CardHeader className="border-b border-border px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success">
                      <ShoppingCart className="h-4 w-4" />
                    </span>
                    <div>
                      <CardTitle className="text-[14px] font-bold text-foreground">
                        Order Items ({order.items.length})
                      </CardTitle>
                      <CardDescription className="text-[11px]">
                        Confirmed produce quantities and price snapshots.
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="overflow-x-auto p-0">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <th className="px-5 py-2.5">Product</th>
                        <th className="px-4 py-2.5 text-right">Qty</th>
                        <th className="px-4 py-2.5 text-right">Unit Price</th>
                        <th className="px-5 py-2.5 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {order.items.map((item) => (
                        <tr key={item.id} className="hover:bg-muted/20">
                          <td className="px-5 py-2.5">
                            <div className="font-medium text-foreground">
                              {item.product_name}{" "}
                              <span className="text-xs text-muted-foreground">
                                ({item.hindi_name})
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {item.product_code}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right text-xs tabular-nums">
                            {item.quantity} {item.unit}
                          </td>
                          <td className="px-4 py-2.5 text-right text-xs tabular-nums">
                            ₹{item.unit_selling_price}/{item.unit}
                          </td>
                          <td className="px-5 py-2.5 text-right font-semibold tabular-nums">
                            ₹{item.line_total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              {order.status_history && order.status_history.length > 0 ? (
                <Card className="overflow-hidden rounded-2xl shadow-sm">
                  <CardHeader className="border-b border-border px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-warning">
                        <Clock className="h-4 w-4" />
                      </span>
                      <div>
                        <CardTitle className="text-[14px] font-bold text-foreground">
                          Status History
                        </CardTitle>
                        <CardDescription className="text-[11px]">
                          Audit trail of lifecycle transitions.
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="divide-y p-0">
                    {order.status_history.map((h) => (
                      <div
                        key={h.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <StatusBadge variant={statusVariant(h.to_status)} className="capitalize">
                            {h.to_status}
                          </StatusBadge>
                          {h.reason ? (
                            <span className="text-muted-foreground">{h.reason}</span>
                          ) : null}
                        </div>
                        <span className="tabular-nums text-muted-foreground">
                          {formatBusinessDateTime(h.created_at)}
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
