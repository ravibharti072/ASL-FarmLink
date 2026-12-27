"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus, ShoppingCart, Trash2 } from "lucide-react";
import Link from "next/link";

import { AppShell } from "@/components/layouts/app-shell";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { Button } from "@/components/ui/button";
import { addDaysBusinessISO } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { customersService } from "@/services/customers.service";
import { ordersService } from "@/services/orders.service";
import { productsService } from "@/services/products.service";
import type { OrderPaymentMethod, OrderSource } from "@/types/order";

function tomorrowISO() {
  return addDaysBusinessISO(1);
}

interface OrderLineDraft {
  product_id: string;
  quantity: string;
}

export default function AdminNewOrderPage() {
  const router = useRouter();

  const customersQuery = useQuery({
    queryKey: ["admin-order-customers"],
    queryFn: () => customersService.list({ status: "active", page_size: 100 }),
  });

  const productsQuery = useQuery({
    queryKey: ["admin-order-products"],
    queryFn: () => productsService.list({ status: "active", page_size: 100 }),
  });

  const customers = customersQuery.data?.data ?? [];
  const products = React.useMemo(
    () => (productsQuery.data?.data ?? []).filter((p) => p.current_selling_price !== null),
    [productsQuery.data]
  );

  const [customerId, setCustomerId] = React.useState("");
  const [source, setSource] = React.useState<OrderSource>("whatsapp");
  const [deliveryDate, setDeliveryDate] = React.useState(tomorrowISO);
  const [deliveryTime, setDeliveryTime] = React.useState("07:00 AM - 09:00 AM");
  const [deliveryAddress, setDeliveryAddress] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState<OrderPaymentMethod>("cash");
  const [discountAmount, setDiscountAmount] = React.useState("0.00");
  const [deliveryCharges, setDeliveryCharges] = React.useState("0.00");
  const [notes, setNotes] = React.useState("");
  const [cutoffOverridden, setCutoffOverridden] = React.useState(false);
  const [cutoffOverrideReason, setCutoffOverrideReason] = React.useState("");
  const [lines, setLines] = React.useState<OrderLineDraft[]>([{ product_id: "", quantity: "1" }]);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleCustomerChange = React.useCallback((id: string) => {
    setCustomerId(id);
    if (!id) return;
    void customersService.getDetail(id).then((c) => {
      setDeliveryAddress(c.delivery_address);
      setPaymentMethod(c.preferred_payment_method as OrderPaymentMethod);
      if (c.preferred_delivery_time) setDeliveryTime(c.preferred_delivery_time);
    });
  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const preselected = new URLSearchParams(window.location.search).get("customer_id");
    if (preselected) {
      handleCustomerChange(preselected);
    }
  }, [handleCustomerChange]);

  const subtotal = React.useMemo(() => {
    return lines.reduce((sum, l) => {
      const p = products.find((x) => x.id === l.product_id);
      if (!p || !p.current_selling_price) return sum;
      return sum + Number(p.current_selling_price) * Number(l.quantity || 0);
    }, 0);
  }, [lines, products]);

  const total = Math.max(
    0,
    subtotal - Number(discountAmount || 0) + Number(deliveryCharges || 0)
  );

  const createMutation = useMutation({
    mutationFn: () =>
      ordersService.createOrder({
        customer_id: customerId,
        source,
        items: lines.filter((l) => l.product_id && Number(l.quantity) > 0),
        requested_delivery_date: deliveryDate,
        requested_delivery_time: deliveryTime || null,
        delivery_address: deliveryAddress || null,
        payment_method: paymentMethod,
        discount_amount: discountAmount || "0.00",
        delivery_charges: deliveryCharges || "0.00",
        customer_notes: notes || null,
        cutoff_overridden: cutoffOverridden,
        cutoff_override_reason: cutoffOverridden ? cutoffOverrideReason : null,
      }),
    onSuccess: (order) => {
      router.push(`/admin/orders/${order.id}`);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!customerId) {
      setErrorMsg("Please select a customer.");
      return;
    }
    if (lines.every((l) => !l.product_id || Number(l.quantity) <= 0)) {
      setErrorMsg("Add at least one valid product and quantity.");
      return;
    }
    createMutation.mutate();
  };

  return (
    <RouteGuard requiredPermissions={["orders.create"]}>
      <AppShell>
        <div className="space-y-6">
          <PageHeader
            kicker="Operations"
            icon={ShoppingCart}
            title="Quick Order Entry"
            description="Enter customer orders received via WhatsApp, phone call, or manual entry."
            actions={
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/orders">
                  <ArrowLeft className="h-4 w-4" />
                  Back to Orders
                </Link>
              </Button>
            }
          />

          {errorMsg ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {errorMsg}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Customer &amp; Channel</CardTitle>
                <CardDescription>
                  Select the commercial customer and how the order was received.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Customer</label>
                  <Select
                    value={customerId || "__none__"}
                    onValueChange={(v) => handleCustomerChange(v === "__none__" ? "" : v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select active customer..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Select active customer...</SelectItem>
                      {customers.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.business_name} ({c.customer_code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Order Source</label>
                  <Select value={source} onValueChange={(v) => setSource(v as OrderSource)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select order source" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="whatsapp">WhatsApp</SelectItem>
                      <SelectItem value="phone_call">Phone Call</SelectItem>
                      <SelectItem value="manual">Manual</SelectItem>
                      <SelectItem value="web_portal">Web Portal</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Delivery Date</label>
                  <Input
                    type="date"
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Delivery Window</label>
                  <Input
                    value={deliveryTime}
                    onChange={(e) => setDeliveryTime(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">Delivery Address</label>
                  <Input
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    required
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">Order Items (Published Prices)</CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setLines([...lines, { product_id: "", quantity: "1" }])}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add Row
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {lines.map((line, idx) => {
                  const selected = products.find((p) => p.id === line.product_id);
                  const lineTotal =
                    selected && selected.current_selling_price
                      ? Number(selected.current_selling_price) * Number(line.quantity || 0)
                      : 0;
                  return (
                    <div key={idx} className="flex flex-wrap items-center gap-2">
                      <div className="min-w-[220px] flex-1">
                        <Select
                          value={line.product_id || "__none__"}
                          onValueChange={(v) =>
                            setLines(
                              lines.map((item, i) =>
                                i === idx
                                  ? { ...item, product_id: v === "__none__" ? "" : v }
                                  : item
                              )
                            )
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select priced product..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">Select priced product...</SelectItem>
                            {products.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name} ({p.hindi_name}) — ₹{p.current_selling_price}/{p.base_unit}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <Input
                        type="number"
                        step="0.5"
                        min="0.1"
                        value={line.quantity}
                        onChange={(e) =>
                          setLines(
                            lines.map((item, i) =>
                              i === idx ? { ...item, quantity: e.target.value } : item
                            )
                          )
                        }
                        className="w-24"
                      />
                      <span className="w-14 text-xs text-muted-foreground">
                        {selected?.base_unit ?? "unit"}
                      </span>
                      <span className="w-24 text-right text-sm font-semibold">
                        ₹{lineTotal.toFixed(2)}
                      </span>
                      {lines.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      ) : null}
                    </div>
                  );
                })}

                <div className="grid gap-4 border-t pt-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Discount (₹)</label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Delivery Charges (₹)</label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={deliveryCharges}
                      onChange={(e) => setDeliveryCharges(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Payment Method</label>
                    <Select
                      value={paymentMethod}
                      onValueChange={(v) => setPaymentMethod(v as OrderPaymentMethod)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select payment method" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="upi">UPI</SelectItem>
                        <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={cutoffOverridden}
                      onChange={(e) => setCutoffOverridden(e.target.checked)}
                    />
                    Override daily cutoff time (if same-day order is past cutoff)
                  </label>
                  {cutoffOverridden ? (
                    <Input
                      placeholder="Cutoff override reason (required)"
                      value={cutoffOverrideReason}
                      onChange={(e) => setCutoffOverrideReason(e.target.value)}
                      required
                    />
                  ) : null}
                  <Input
                    placeholder="Customer notes (optional)"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                <div className="flex items-center justify-between border-t pt-4">
                  <div className="text-lg font-bold">Total: ₹{total.toFixed(2)}</div>
                  <Button type="submit" disabled={createMutation.isPending}>
                    {createMutation.isPending ? "Creating Order..." : "Create Order"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>
        </div>
      </AppShell>
    </RouteGuard>
  );
}
