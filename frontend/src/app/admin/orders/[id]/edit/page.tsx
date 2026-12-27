"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Save, ShoppingCart, Trash2 } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ordersService } from "@/services/orders.service";
import { productsService } from "@/services/products.service";
import type { OrderPaymentMethod } from "@/types/order";

function toScaledBigInt(raw: string, decimals: number): bigint {
  const cleaned = String(raw ?? "0").trim().replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return BigInt(0);
  const negative = cleaned.startsWith("-");
  const abs = negative ? cleaned.slice(1) : cleaned;
  const [whole = "0", frac = ""] = abs.split(".");
  const scaled = BigInt(whole) * BigInt(10 ** decimals) + BigInt(frac.padEnd(decimals, "0").slice(0, decimals));
  return negative ? -scaled : scaled;
}

function formatPaise(paise: bigint): string {
  const negative = paise < BigInt(0);
  const abs = negative ? -paise : paise;
  const rupees = abs / BigInt(100);
  const cents = String(abs % BigInt(100)).padStart(2, "0");
  return `${negative ? "-" : ""}${rupees.toString()}.${cents}`;
}

export default function AdminEditPendingOrderPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const orderQuery = useQuery({
    queryKey: ["admin-order-edit", params.id],
    queryFn: () => ordersService.getOrder(params.id),
  });

  const productsQuery = useQuery({
    queryKey: ["admin-order-edit-products"],
    queryFn: () => productsService.list({ status: "active", page_size: 100 }),
  });

  const products = React.useMemo(
    () => (productsQuery.data?.data ?? []).filter((p) => p.current_selling_price !== null),
    [productsQuery.data]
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
    if (!o) return;
    setDeliveryDate(o.requested_delivery_date);
    setDeliveryTime(o.requested_delivery_time ?? "");
    setDeliveryAddress(o.delivery_address);
    setPaymentMethod(o.payment_method);
    setDiscountAmount(o.discount_amount);
    setDeliveryCharges(o.delivery_charges);
    setNotes(o.customer_notes ?? "");
    setLines(o.items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })));
  }, [orderQuery.data]);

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
        // Round half up when converting (paise * milli) / 1000 -> paise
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
      ordersService.updatePendingOrder(params.id, {
        items: lines.filter((l) => l.product_id && toScaledBigInt(l.quantity, 3) > BigInt(0)),
        requested_delivery_date: deliveryDate,
        requested_delivery_time: deliveryTime || null,
        delivery_address: deliveryAddress,
        payment_method: paymentMethod,
        discount_amount: discountAmount || "0.00",
        delivery_charges: deliveryCharges || "0.00",
        customer_notes: notes || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-order-detail", params.id] });
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      router.push(`/admin/orders/${params.id}`);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    updateMutation.mutate();
  };

  const order = orderQuery.data;

  return (
    <RouteGuard requiredPermissions={["orders.update"]}>
      <AppShell>
        <div className="space-y-6">
          <PageHeader
            kicker="Operations"
            icon={ShoppingCart}
            title={`Edit Pending Order ${order?.order_number ?? ""}`.trim()}
            description={
              order
                ? `${order.customer_name} • ${order.customer_code}`
                : "Update delivery details, charges, and line items before confirmation."
            }
            badge={
              order ? (
                <StatusBadge variant={order.status === "pending" ? "warning" : "neutral"}>
                  {order.status}
                </StatusBadge>
              ) : undefined
            }
            actions={
              <Link href={`/admin/orders/${params.id}`}>
                <Button variant="outline">
                  <ArrowLeft className="h-4 w-4" />
                  Back to Order
                </Button>
              </Link>
            }
          />

          {errorMsg ? (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {errorMsg}
            </div>
          ) : null}

          {order && order.status !== "pending" ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-destructive">
                Only pending orders can be edited.
              </CardContent>
            </Card>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"
            >
              <div className="space-y-6">
                <Card>
                  <CardHeader className="border-b pb-4">
                    <CardTitle className="text-base">Delivery &amp; Charges</CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-4 pt-5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Delivery Date
                      </label>
                      <Input
                        type="date"
                        value={deliveryDate}
                        onChange={(e) => setDeliveryDate(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Delivery Window
                      </label>
                      <Input
                        value={deliveryTime}
                        onChange={(e) => setDeliveryTime(e.target.value)}
                        placeholder="e.g. 06:30 - 08:00 AM"
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Delivery Address
                      </label>
                      <Input
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Discount (₹)
                      </label>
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
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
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
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Payment Method
                      </label>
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
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Notes
                      </label>
                      <Input
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Optional instructions..."
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card className="overflow-hidden">
                  <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
                    <div>
                      <CardTitle className="text-base">Order Items</CardTitle>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {computed.validItemCount} line item(s) configured
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setLines([...lines, { product_id: "", quantity: "1" }])}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Row
                    </Button>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="hidden grid-cols-[minmax(0,1fr)_120px_110px_44px] gap-3 border-b bg-muted/40 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:grid">
                      <span>Product</span>
                      <span>Quantity</span>
                      <span className="text-right">Line Total</span>
                      <span />
                    </div>
                    <div className="divide-y">
                      {lines.map((line, idx) => {
                        const lineTotal = computed.lineTotalsPaise[idx] ?? BigInt(0);
                        return (
                          <div
                            key={idx}
                            className="grid items-center gap-3 px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_120px_110px_44px]"
                          >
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
                                <SelectValue placeholder="Select product..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none__">Select product...</SelectItem>
                                {products.map((p) => (
                                  <SelectItem key={p.id} value={p.id}>
                                    {p.name} ({p.hindi_name}) — ₹{p.current_selling_price}/{p.base_unit}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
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
                              className="tabular-nums"
                            />
                            <p className="text-right text-sm font-semibold tabular-nums text-foreground">
                              ₹{formatPaise(lineTotal)}
                            </p>
                            <div className="flex justify-end">
                              {lines.length > 1 ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-9 w-9 p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                  onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                                  aria-label="Remove item"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              </div>

              <div className="space-y-4 lg:sticky lg:top-6">
                <Card className="aerostate-hero-card border-transparent">
                  <CardContent className="p-5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-foreground/80">
                      Estimated Order Total
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tracking-tight tabular-nums text-white">
                      ₹{formatPaise(computed.grandTotalPaise)}
                    </p>
                    <p className="mt-1 text-xs text-primary-foreground/75">
                      {computed.validItemCount} item(s) • {paymentMethod.replace("_", " ").toUpperCase()}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">Price Breakdown</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2.5 text-sm">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Items Subtotal</span>
                      <span className="font-medium tabular-nums text-foreground">
                        ₹{formatPaise(computed.subtotalPaise)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Delivery Charges</span>
                      <span className="font-medium tabular-nums text-foreground">
                        +₹{formatPaise(computed.deliveryPaise)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Discount</span>
                      <span className="font-medium tabular-nums text-success">
                        −₹{formatPaise(computed.discountPaise)}
                      </span>
                    </div>
                    <div className="border-t pt-2.5">
                      <div className="flex items-center justify-between font-bold text-foreground">
                        <span>Net Total</span>
                        <span className="tabular-nums">₹{formatPaise(computed.grandTotalPaise)}</span>
                      </div>
                    </div>

                    <div className="space-y-2 pt-3">
                      <Button
                        type="submit"
                        className="w-full"
                        disabled={updateMutation.isPending}
                      >
                        <Save className="h-4 w-4" />
                        {updateMutation.isPending ? "Saving..." : "Save Changes"}
                      </Button>
                      <Link href={`/admin/orders/${params.id}`} className="block">
                        <Button type="button" variant="outline" className="w-full">
                          Cancel
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </form>
          )}
        </div>
      </AppShell>
    </RouteGuard>
  );
}
