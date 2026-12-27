"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, RotateCcw } from "lucide-react";

import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CustomerPortalShell } from "@/features/orders/customer-portal-shell";
import { useCustomerCart } from "@/features/orders/use-customer-cart";
import { ordersService } from "@/services/orders.service";

function CustomerOrderDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { totalCount, replaceCart } = useCustomerCart();
  const isConfirmedBanner = searchParams.get("confirmed") === "1";

  const orderQuery = useQuery({
    queryKey: ["customer-order-detail", params.id],
    queryFn: () => ordersService.getOrder(params.id),
  });

  const order = orderQuery.data;

  const handleReorder = () => {
    if (!order) return;
    replaceCart(
      order.items.map((item) => ({
        product_id: item.product_id,
        product_code: item.product_code,
        name: item.product_name,
        hindi_name: item.hindi_name,
        unit: item.unit,
        unit_selling_price: item.unit_selling_price,
        quantity: Number(item.quantity),
      }))
    );
    router.push("/customer/cart");
  };

  return (
    <CustomerPortalShell cartCount={totalCount}>
      <div className="space-y-6">
        {isConfirmedBanner ? (
          <div className="flex items-start gap-3 rounded-lg border border-secondary/40 bg-secondary/10 p-4">
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-secondary" />
            <div>
              <h2 className="font-semibold">Order Submitted Successfully!</h2>
              <p className="text-sm text-muted-foreground">
                Your order has been received and will be confirmed by ASL FarmLink operations.
              </p>
            </div>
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
                  Requested Delivery: {order.requested_delivery_date}
                  {order.requested_delivery_time ? ` (${order.requested_delivery_time})` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={handleReorder}>
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Reorder
                </Button>
                <Link href="/customer/orders">
                  <Button size="sm" variant="ghost">
                    Back to Orders
                  </Button>
                </Link>
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Delivery &amp; Payment</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div>
                    <span className="text-muted-foreground">Address:</span> {order.delivery_address}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Payment Method:</span>{" "}
                    {order.payment_method.toUpperCase()}
                  </div>
                  {order.customer_notes ? (
                    <div>
                      <span className="text-muted-foreground">Notes:</span> {order.customer_notes}
                    </div>
                  ) : null}
                  {order.cancellation_reason ? (
                    <div className="text-destructive">
                      Cancellation Reason: {order.cancellation_reason}
                    </div>
                  ) : null}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Order Totals</CardTitle>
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
                    <span>Total Amount</span>
                    <span>₹{order.total_amount}</span>
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Order Items</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Product</th>
                      <th className="py-2 pr-3 font-medium">Quantity</th>
                      <th className="py-2 pr-3 font-medium">Rate</th>
                      <th className="py-2 font-medium">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {order.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-3 font-medium">
                          {item.product_name}{" "}
                          <span className="text-xs text-muted-foreground">({item.hindi_name})</span>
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
          </>
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {orderQuery.isLoading ? "Loading order details..." : "Order not found."}
            </CardContent>
          </Card>
        )}
      </div>
    </CustomerPortalShell>
  );
}

export default function CustomerOrderDetailPage() {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading...</div>}>
      <CustomerOrderDetailContent />
    </React.Suspense>
  );
}
