"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Pencil, Printer } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ordersService } from "@/services/orders.service";

export default function AdminOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const canUpdate = hasPermission("orders.update");
  const canCancel = hasPermission("orders.cancel");
  const canManageFinance = hasPermission("finance.manage");
  const queryClient = useQueryClient();

  const [cancelReason, setCancelReason] = React.useState("");
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const orderQuery = useQuery({
    queryKey: ["admin-order-detail", params.id],
    queryFn: () => ordersService.getOrder(params.id),
  });

  const transitionMutation = useMutation({
    mutationFn: (vars: {
      to_status: "confirmed" | "processing" | "packed" | "dispatched" | "delivered" | "cancelled";
      reason?: string;
    }) => ordersService.transitionOrder(params.id, vars),
    onSuccess: () => {
      setErrorMsg(null);
      setCancelReason("");
      queryClient.invalidateQueries({ queryKey: ["admin-order-detail", params.id] });
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const order = orderQuery.data;

  const nextOperationalAction = (status: string) => {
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
  };

  return (
    <RouteGuard requiredPermissions={["orders.read"]}>
      <AppShell>
        <div className="space-y-6">
          {errorMsg ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {errorMsg}
            </div>
          ) : null}

          {order ? (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-2xl font-bold tracking-tight">{order.order_number}</h1>
                    <StatusBadge>{order.status}</StatusBadge>
                    <StatusBadge variant="neutral">{order.payment_status}</StatusBadge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {order.customer_name} ({order.customer_code}) · Source:{" "}
                    {order.source.replace("_", " ")}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => window.print()}>
                    <Printer className="mr-1.5 h-3.5 w-3.5" />
                    Print Summary
                  </Button>
                  {canUpdate && order.status === "pending" ? (
                    <Link href={`/admin/orders/${order.id}/edit`}>
                      <Button variant="outline" size="sm">
                        <Pencil className="mr-1.5 h-3.5 w-3.5" />
                        Edit Pending
                      </Button>
                    </Link>
                  ) : null}
                  {canManageFinance && order.status === "delivered" ? (
                    <Link href={`/admin/finance/invoices?order_id=${order.id}`}>
                      <Button size="sm">
                        <FileText className="mr-1.5 h-3.5 w-3.5" />
                        Generate GST Invoice
                      </Button>
                    </Link>
                  ) : null}
                  {canUpdate && nextOperationalAction(order.status) ? (
                    <Button
                      size="sm"
                      onClick={() =>
                        transitionMutation.mutate({
                          to_status: nextOperationalAction(order.status)!.to,
                        })
                      }
                      disabled={transitionMutation.isPending}
                    >
                      {nextOperationalAction(order.status)!.label}
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Delivery &amp; Customer Info</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div>
                      <span className="text-muted-foreground">Mobile:</span> {order.customer_mobile}
                    </div>
                    <div>
                      <span className="text-muted-foreground">Delivery Date:</span>{" "}
                      {order.requested_delivery_date} {order.requested_delivery_time ?? ""}
                    </div>
                    <div>
                      <span className="text-muted-foreground">Address:</span>{" "}
                      {order.delivery_address}
                    </div>
                    <div>
                      <span className="text-muted-foreground">Payment Method:</span>{" "}
                      {order.payment_method.toUpperCase()}
                    </div>
                    {order.cutoff_overridden ? (
                      <div className="text-xs text-muted-foreground">
                        Cutoff Overridden: {order.cutoff_override_reason}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Financial Summary</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Subtotal</span>
                      <span>₹{order.subtotal_amount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Discount</span>
                      <span>-₹{order.discount_amount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Delivery Charges</span>
                      <span>₹{order.delivery_charges}</span>
                    </div>
                    <div className="flex justify-between border-t pt-2 text-base font-bold">
                      <span>Total</span>
                      <span>₹{order.total_amount}</span>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Ordered Items</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Product</th>
                        <th className="py-2 pr-3 font-medium">Qty</th>
                        <th className="py-2 pr-3 font-medium">Selling Price</th>
                        <th className="py-2 font-medium">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {order.items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 pr-3 font-medium">
                            {item.product_name} ({item.hindi_name})
                          </td>
                          <td className="py-2 pr-3">
                            {item.quantity} {item.unit}
                          </td>
                          <td className="py-2 pr-3">₹{item.unit_selling_price}</td>
                          <td className="py-2 font-semibold">₹{item.line_total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              <div className="grid gap-6 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Status History</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {order.status_history.map((h) => (
                      <div key={h.id} className="flex justify-between border-b pb-1.5 text-xs">
                        <span>
                          <strong>{h.to_status}</strong>
                          {h.reason ? ` — ${h.reason}` : ""}
                        </span>
                        <span className="text-muted-foreground">
                          {new Date(h.created_at).toLocaleString("en-IN")}
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                {canCancel &&
                ["pending", "confirmed", "processing", "packed"].includes(order.status) ? (
                  <Card className="border-destructive/30">
                    <CardHeader>
                      <CardTitle className="text-base text-destructive">Cancel Order</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <Input
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Cancellation reason (required)"
                      />
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={!cancelReason.trim() || transitionMutation.isPending}
                        onClick={() =>
                          transitionMutation.mutate({
                            to_status: "cancelled",
                            reason: cancelReason,
                          })
                        }
                      >
                        Cancel Order
                      </Button>
                    </CardContent>
                  </Card>
                ) : null}
              </div>
            </>
          ) : (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                {orderQuery.isLoading ? "Loading order..." : "Order not found."}
              </CardContent>
            </Card>
          )}
        </div>
      </AppShell>
    </RouteGuard>
  );
}
