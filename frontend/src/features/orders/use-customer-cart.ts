"use client";

import * as React from "react";

export interface CartItem {
  product_id: string;
  product_code: string;
  name: string;
  hindi_name: string;
  unit: string;
  unit_selling_price: string;
  quantity: number;
}

const CART_KEY = "asl_farmlink_customer_cart_v1";

const MONEY_RE = /^\d+(\.\d{1,2})?$/;

function toScaledBigInt(raw: string, decimals: number): bigint {
  const cleaned = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return BigInt(0);
  const [whole = "0", frac = ""] = cleaned.split(".");
  const padded = (frac + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(whole + padded);
}

function isValidCartItem(value: unknown): value is CartItem {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.product_id === "string" &&
    typeof v.product_code === "string" &&
    typeof v.name === "string" &&
    typeof v.hindi_name === "string" &&
    typeof v.unit === "string" &&
    typeof v.unit_selling_price === "string" &&
    MONEY_RE.test(v.unit_selling_price) &&
    typeof v.quantity === "number" &&
    Number.isFinite(v.quantity) &&
    v.quantity > 0
  );
}

function readCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidCartItem) : [];
  } catch {
    return [];
  }
}

export function useCustomerCart() {
  const [items, setItems] = React.useState<CartItem[]>([]);
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    setItems(readCart());
    setHydrated(true);
  }, []);

  const persist = React.useCallback((next: CartItem[]) => {
    setItems(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(CART_KEY, JSON.stringify(next));
    }
  }, []);

  const addItem = React.useCallback(
    (item: Omit<CartItem, "quantity">, quantity: number) => {
      if (!Number.isFinite(quantity) || quantity <= 0) return;
      setItems((prev) => {
        const existing = prev.find((i) => i.product_id === item.product_id);
        const next = existing
          ? prev.map((i) =>
              i.product_id === item.product_id
                ? { ...i, quantity: Number((i.quantity + quantity).toFixed(3)) }
                : i
            )
          : [...prev, { ...item, quantity: Number(quantity.toFixed(3)) }];
        if (typeof window !== "undefined") {
          window.localStorage.setItem(CART_KEY, JSON.stringify(next));
        }
        return next;
      });
    },
    []
  );

  const setQuantity = React.useCallback((productId: string, quantity: number) => {
    setItems((prev) => {
      const next =
        !Number.isFinite(quantity) || quantity <= 0
          ? prev.filter((i) => i.product_id !== productId)
          : prev.map((i) =>
              i.product_id === productId ? { ...i, quantity: Number(quantity.toFixed(3)) } : i
            );
      if (typeof window !== "undefined") {
        window.localStorage.setItem(CART_KEY, JSON.stringify(next));
      }
      return next;
    });
  }, []);

  const replaceCart = React.useCallback(
    (nextItems: CartItem[]) => {
      persist(nextItems.filter(isValidCartItem));
    },
    [persist]
  );

  const clearCart = React.useCallback(() => {
    persist([]);
  }, [persist]);

  const subtotal = React.useMemo(() => {
    // Exact integer arithmetic: price (2 dp) * qty (3 dp) = 5 dp -> round to paise (2 dp)
    let totalScaled = BigInt(0);
    for (const i of items) {
      const pricePaise = toScaledBigInt(i.unit_selling_price || "0", 2);
      const qtyMilli = toScaledBigInt(i.quantity.toFixed(3), 3);
      totalScaled += pricePaise * qtyMilli;
    }
    const paise = (totalScaled + BigInt(500)) / BigInt(1000);
    return Number(paise) / 100;
  }, [items]);

  return {
    items,
    hydrated,
    subtotal,
    totalCount: items.length,
    addItem,
    setQuantity,
    replaceCart,
    clearCart,
  };
}
