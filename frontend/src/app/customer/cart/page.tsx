"use client";

import Link from "next/link";
import { ArrowRight, ShoppingCart, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CustomerPortalShell } from "@/features/orders/customer-portal-shell";
import { useCustomerCart } from "@/features/orders/use-customer-cart";

export default function CustomerCartPage() {
  const { items, subtotal, totalCount, setQuantity, clearCart } = useCustomerCart();

  return (
    <CustomerPortalShell cartCount={totalCount}>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Shopping Cart</h1>
            <p className="text-sm text-muted-foreground">
              Review your items and quantities before checkout.
            </p>
          </div>
          {items.length > 0 ? (
            <Button variant="ghost" size="sm" onClick={clearCart}>
              Clear Cart
            </Button>
          ) : null}
        </div>

        {items.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <ShoppingCart className="h-10 w-10 text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">Your cart is empty.</p>
              <Link href="/customer">
                <Button size="sm">Browse Catalogue</Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Cart Items ({items.length})</CardTitle>
              </CardHeader>
              <CardContent className="divide-y">
                {items.map((item) => {
                  const lineTotal = Number(item.unit_selling_price) * item.quantity;
                  return (
                    <div
                      key={item.product_id}
                      className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="font-medium">
                          {item.name}{" "}
                          <span className="text-xs text-muted-foreground">({item.hindi_name})</span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          ₹{item.unit_selling_price} / {item.unit}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Input
                          type="number"
                          step="0.5"
                          min="0.1"
                          value={item.quantity}
                          onChange={(e) => setQuantity(item.product_id, Number(e.target.value))}
                          className="w-24"
                        />
                        <span className="text-xs text-muted-foreground">{item.unit}</span>
                        <div className="w-20 text-right font-semibold">₹{lineTotal.toFixed(2)}</div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setQuantity(item.product_id, 0)}
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card className="h-fit">
              <CardHeader>
                <CardTitle className="text-base">Order Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Estimated Subtotal</span>
                  <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Final totals are validated by ASL FarmLink at checkout using published prices.
                </p>
                <Link href="/customer/checkout" className="block">
                  <Button className="w-full">
                    Proceed to Checkout
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </CustomerPortalShell>
  );
}
