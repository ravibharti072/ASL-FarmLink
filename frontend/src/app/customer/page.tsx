/* eslint-disable @next/next/no-img-element */
"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Package, Plus, ShoppingCart } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CustomerPortalShell } from "@/features/orders/customer-portal-shell";
import { useCustomerCart } from "@/features/orders/use-customer-cart";
import { productsService } from "@/services/products.service";
import type { ProductListItem } from "@/types/product";

export default function CustomerCataloguePage() {
  const { items: cartItems, subtotal, totalCount, addItem } = useCustomerCart();
  const [search, setSearch] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [qtyInputs, setQtyInputs] = React.useState<Record<string, string>>({});
  const [addedFeedback, setAddedFeedback] = React.useState<string | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ["customer-product-categories"],
    queryFn: () => productsService.listCategories(true),
  });

  const productsQuery = useQuery({
    queryKey: ["customer-catalogue-products", search, categoryId],
    queryFn: () =>
      productsService.list({
        search: search || undefined,
        category_id: categoryId || undefined,
        status: "active",
        page_size: 100,
      }),
  });

  const orderableProducts = React.useMemo(
    () =>
      (productsQuery.data?.data ?? []).filter(
        (p) => p.status === "active" && p.current_selling_price !== null
      ),
    [productsQuery.data]
  );

  const handleAdd = (product: ProductListItem) => {
    const rawQty = qtyInputs[product.id] ?? "1";
    const qty = Number(rawQty);
    if (!qty || qty <= 0 || !product.current_selling_price) return;
    addItem(
      {
        product_id: product.id,
        product_code: product.product_code,
        name: product.name,
        hindi_name: product.hindi_name,
        unit: product.base_unit,
        unit_selling_price: product.current_selling_price,
      },
      qty
    );
    setAddedFeedback(`Added ${qty} ${product.base_unit} of ${product.name} to cart.`);
  };

  return (
    <CustomerPortalShell cartCount={totalCount}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Fresh Produce Catalogue</h1>
            <p className="text-sm text-muted-foreground">
              Browse active farm-fresh produce at published B2B rates.
            </p>
          </div>
          {cartItems.length > 0 ? (
            <Link href="/customer/cart">
              <Button size="sm">
                <ShoppingCart className="mr-2 h-4 w-4" />
                View Cart ({totalCount}) · ₹{subtotal.toFixed(2)}
              </Button>
            </Link>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search English or Hindi name..."
            className="sm:w-72"
          />
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant={categoryId === "" ? "default" : "outline"}
              onClick={() => setCategoryId("")}
            >
              All
            </Button>
            {(categoriesQuery.data ?? []).map((cat) => (
              <Button
                key={cat.id}
                size="sm"
                variant={categoryId === cat.id ? "default" : "outline"}
                onClick={() => setCategoryId(cat.id)}
              >
                {cat.name}
              </Button>
            ))}
          </div>
        </div>

        {addedFeedback ? (
          <div className="rounded-md border border-primary/30 bg-primary/5 px-4 py-2 text-sm">
            {addedFeedback}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {orderableProducts.map((product) => (
            <Card key={product.id} className="overflow-hidden">
              <div className="flex h-36 items-center justify-center bg-muted/40">
                {product.image_url ? (
                  <img
                    src={product.image_url}
                    alt={product.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Package className="h-10 w-10 text-muted-foreground/50" />
                )}
              </div>
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold leading-tight">{product.name}</h2>
                    <p className="text-xs text-muted-foreground">
                      {product.hindi_name} · {product.category_name}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-bold text-primary">
                      ₹{product.current_selling_price}
                    </div>
                    <div className="text-[11px] text-muted-foreground">per {product.base_unit}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={qtyInputs[product.id] ?? "1"}
                    onChange={(e) =>
                      setQtyInputs((prev) => ({ ...prev, [product.id]: e.target.value }))
                    }
                    className="w-24"
                    aria-label={`Quantity for ${product.name}`}
                  />
                  <span className="text-xs text-muted-foreground">{product.base_unit}</span>
                  <Button size="sm" className="ml-auto" onClick={() => handleAdd(product)}>
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    Add
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {!productsQuery.isLoading && orderableProducts.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No active priced products match your search.
            </CardContent>
          </Card>
        ) : null}
      </div>
    </CustomerPortalShell>
  );
}
