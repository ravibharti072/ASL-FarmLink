"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CustomerPortalShell } from "@/features/orders/customer-portal-shell";
import { useCustomerCart } from "@/features/orders/use-customer-cart";
import { ordersService } from "@/services/orders.service";
import type { OrderPaymentMethod } from "@/types/order";

export default function CustomerProfilePage() {
  const { totalCount } = useCustomerCart();
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: ["customer-portal-profile"],
    queryFn: () => ordersService.getPortalProfile(),
  });

  const [deliveryAddress, setDeliveryAddress] = React.useState("");
  const [preferredTime, setPreferredTime] = React.useState("");
  const [instructions, setInstructions] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState<OrderPaymentMethod>("cash");
  const [savedMsg, setSavedMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (profileQuery.data) {
      setDeliveryAddress(profileQuery.data.delivery_address);
      setPreferredTime(profileQuery.data.preferred_delivery_time ?? "");
      setInstructions(profileQuery.data.delivery_instructions ?? "");
      setPaymentMethod(profileQuery.data.preferred_payment_method);
    }
  }, [profileQuery.data]);

  const updateMutation = useMutation({
    mutationFn: () =>
      ordersService.updatePortalProfile({
        delivery_address: deliveryAddress,
        preferred_delivery_time: preferredTime || null,
        delivery_instructions: instructions || null,
        preferred_payment_method: paymentMethod,
      }),
    onSuccess: () => {
      setSavedMsg("Delivery profile updated.");
      queryClient.invalidateQueries({ queryKey: ["customer-portal-profile"] });
    },
  });

  const p = profileQuery.data;

  return (
    <CustomerPortalShell cartCount={totalCount}>
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Business Profile &amp; Delivery</h1>
          <p className="text-sm text-muted-foreground">
            Manage your delivery address and ordering preferences.
          </p>
        </div>

        {savedMsg ? (
          <div className="rounded-md border border-primary/30 bg-primary/5 px-4 py-2 text-sm">
            {savedMsg}
          </div>
        ) : null}

        {p ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{p.business_name}</CardTitle>
              <CardDescription>
                {p.customer_code} · {p.contact_person_name} · {p.mobile_number}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium">Delivery Address</label>
                <Input
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Preferred Delivery Window</label>
                  <Input
                    value={preferredTime}
                    onChange={(e) => setPreferredTime(e.target.value)}
                    placeholder="e.g. 06:30 AM - 08:30 AM"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Preferred Payment Method</label>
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
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Delivery Instructions</label>
                <Input
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Gate/kitchen receiving instructions"
                />
              </div>
              <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                <span>
                  Payment Terms: <strong className="text-foreground">{p.payment_terms}</strong>
                  {p.credit_limit ? ` · Credit Limit: ₹${p.credit_limit}` : ""}
                </span>
                <Button
                  size="sm"
                  onClick={() => updateMutation.mutate()}
                  disabled={updateMutation.isPending}
                >
                  {updateMutation.isPending ? "Saving..." : "Save Preferences"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </CustomerPortalShell>
  );
}
