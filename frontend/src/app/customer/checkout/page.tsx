"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { addDaysBusinessISO } from "@/lib/utils";
import { CustomerPortalShell } from "@/features/orders/customer-portal-shell";
import { useCustomerCart } from "@/features/orders/use-customer-cart";
import { ordersService } from "@/services/orders.service";
import type { OrderPaymentMethod } from "@/types/order";

function tomorrowISO() {
  return addDaysBusinessISO(1);
}

export default function CustomerCheckoutPage() {
  const router = useRouter();
  const { items, subtotal, totalCount, clearCart } = useCustomerCart();

  const profileQuery = useQuery({
    queryKey: ["customer-portal-profile"],
    queryFn: () => ordersService.getPortalProfile(),
  });

  const [deliveryDate, setDeliveryDate] = React.useState(tomorrowISO);
  const [deliveryTime, setDeliveryTime] = React.useState("07:00 AM - 09:00 AM");
  const [deliveryAddress, setDeliveryAddress] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState<OrderPaymentMethod>("cash");
  const [notes, setNotes] = React.useState("");
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [idempotencyKey] = React.useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`
  );

  React.useEffect(() => {
    if (profileQuery.data) {
      setDeliveryAddress((prev) => prev || profileQuery.data.delivery_address);
      if (profileQuery.data.preferred_delivery_time) {
        setDeliveryTime(profileQuery.data.preferred_delivery_time);
      }
      setPaymentMethod(profileQuery.data.preferred_payment_method);
    }
  }, [profileQuery.data]);

  const placeOrderMutation = useMutation({
    mutationFn: () =>
      ordersService.createOrder({
        source: "web_portal",
        items: items.map((i) => ({ product_id: i.product_id, quantity: String(i.quantity) })),
        requested_delivery_date: deliveryDate,
        requested_delivery_time: deliveryTime || null,
        delivery_address: deliveryAddress,
        payment_method: paymentMethod,
        customer_notes: notes || null,
        idempotency_key: idempotencyKey,
      }),
    onSuccess: (order) => {
      clearCart();
      router.push(`/customer/orders/${order.id}?confirmed=1`);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (items.length === 0) {
      setErrorMsg("Your cart is empty.");
      return;
    }
    placeOrderMutation.mutate();
  };

  return (
    <CustomerPortalShell cartCount={totalCount}>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Checkout</h1>
          <p className="text-sm text-muted-foreground">
            Confirm your delivery schedule, address, and payment preference.
          </p>
        </div>

        {errorMsg ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {errorMsg}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Delivery &amp; Payment Details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Requested Delivery Date</label>
                <Input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Preferred Time Window</label>
                <Input
                  value={deliveryTime}
                  onChange={(e) => setDeliveryTime(e.target.value)}
                  placeholder="e.g. 07:00 AM - 09:00 AM"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Delivery Address</label>
                <Input
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  required
                  minLength={3}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as OrderPaymentMethod)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Notes (Optional)</label>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Packing or delivery instructions"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Items Summary ({items.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {items.map((item) => (
                <div key={item.product_id} className="flex justify-between text-sm">
                  <span>
                    {item.name} × {item.quantity} {item.unit}
                  </span>
                  <span className="font-medium">
                    ₹{(Number(item.unit_selling_price) * item.quantity).toFixed(2)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between border-t pt-3 text-base font-bold">
                <span>Total Amount</span>
                <span>₹{subtotal.toFixed(2)}</span>
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={placeOrderMutation.isPending || items.length === 0}
              >
                {placeOrderMutation.isPending ? "Placing Order..." : "Place Order"}
              </Button>
            </CardContent>
          </Card>
        </form>
      </div>
    </CustomerPortalShell>
  );
}
