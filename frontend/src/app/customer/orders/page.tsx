"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";

import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CustomerPortalShell } from "@/features/orders/customer-portal-shell";
import { useCustomerCart } from "@/features/orders/use-customer-cart";
import { ordersService } from "@/services/orders.service";

function statusVariant(status: string): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (status === "delivered" || status === "confirmed") return "success";
  if (status === "cancelled") return "destructive";
  if (status === "pending") return "warning";
  return "default";
}

export default function CustomerOrdersPage() {
  const router = useRouter();
  const { totalCount, replaceCart } = useCustomerCart();
  const [reorderingId, setReorderingId] = React.useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ["customer-my-orders"],
    queryFn: () => ordersService.listOrders({ page_size: 50 }),
  });

  const handleReorder = async (orderId: string) => {
    setReorderingId(orderId);
    try {
      const detail = await ordersService.getOrder(orderId);
      replaceCart(
        detail.items.map((item) => ({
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
    } finally {
      setReorderingId(null);
    }
  };

  const orders = ordersQuery.data?.data ?? [];

  return (
    <CustomerPortalShell cartCount={totalCount}>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">My Orders</h1>
            <p className="text-sm text-muted-foreground">
              Track your order status, inspect invoices, or reorder past deliveries.
            </p>
          </div>
          <Link href="/customer">
            <Button size="sm">New Order</Button>
          </Link>
        </div>

        <div className="space-y-3">
          {orders.map((order) => (
            <Card key={order.id}>
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/customer/orders/${order.id}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      {order.order_number}
                    </Link>
                    <StatusBadge variant={statusVariant(order.status)}>{order.status}</StatusBadge>
                    <StatusBadge variant="neutral">{order.payment_status}</StatusBadge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Delivery: {order.requested_delivery_date}
                    {order.requested_delivery_time ? ` (${order.requested_delivery_time})` : ""} ·{" "}
                    {order.item_count} item(s)
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-base font-bold">₹{order.total_amount}</div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={reorderingId === order.id}
                    onClick={() => void handleReorder(order.id)}
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                    {reorderingId === order.id ? "Loading..." : "Reorder"}
                  </Button>
                  <Link href={`/customer/orders/${order.id}`}>
                    <Button size="sm" variant="ghost">
                      Details
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}

          {!ordersQuery.isLoading && orders.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                You have not placed any orders yet.
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </CustomerPortalShell>
  );
}
