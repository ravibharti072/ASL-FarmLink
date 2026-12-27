"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Loader2, Plus, Search, ShoppingCart, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addDaysBusinessISO } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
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

interface NewOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const NEW_ORDER_FORM_ID = "new-order-modal-form";

export function NewOrderDialog({ open, onOpenChange }: NewOrderDialogProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const [customerId, setCustomerId] = React.useState("");
  const [customerSearch, setCustomerSearch] = React.useState("");
  const [customerMenuOpen, setCustomerMenuOpen] = React.useState(false);
  const customerPickerRef = React.useRef<HTMLDivElement | null>(null);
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

  const customersQuery = useQuery({
    queryKey: ["admin-order-customers"],
    queryFn: () => customersService.list({ status: "active", page_size: 100 }),
    enabled: open,
  });

  const productsQuery = useQuery({
    queryKey: ["admin-order-products"],
    queryFn: () => productsService.list({ status: "active", page_size: 100 }),
    enabled: open,
  });

  const customers = React.useMemo(
    () => customersQuery.data?.data ?? [],
    [customersQuery.data],
  );
  const selectedCustomer = React.useMemo(
    () => customers.find((c) => c.id === customerId) ?? null,
    [customers, customerId],
  );
  const filteredCustomers = React.useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.business_name.toLowerCase().includes(q) ||
        c.customer_code.toLowerCase().includes(q),
    );
  }, [customers, customerSearch]);

  React.useEffect(() => {
    if (!customerMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        customerPickerRef.current &&
        !customerPickerRef.current.contains(event.target as Node)
      ) {
        setCustomerMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [customerMenuOpen]);

  const products = React.useMemo(
    () => (productsQuery.data?.data ?? []).filter((p) => p.current_selling_price !== null),
    [productsQuery.data],
  );

  const resetForm = React.useCallback(() => {
    setCustomerId("");
    setCustomerSearch("");
    setCustomerMenuOpen(false);
    setSource("whatsapp");
    setDeliveryDate(tomorrowISO());
    setDeliveryTime("07:00 AM - 09:00 AM");
    setDeliveryAddress("");
    setPaymentMethod("cash");
    setDiscountAmount("0.00");
    setDeliveryCharges("0.00");
    setNotes("");
    setCutoffOverridden(false);
    setCutoffOverrideReason("");
    setLines([{ product_id: "", quantity: "1" }]);
    setErrorMsg(null);
  }, []);

  const handleCustomerChange = (id: string) => {
    setCustomerId(id);
    if (!id) return;
    void customersService.getDetail(id).then((c) => {
      setDeliveryAddress(c.delivery_address);
      setPaymentMethod(c.preferred_payment_method as OrderPaymentMethod);
      if (c.preferred_delivery_time) setDeliveryTime(c.preferred_delivery_time);
    });
  };

  const subtotal = React.useMemo(() => {
    return lines.reduce((sum, l) => {
      const p = products.find((x) => x.id === l.product_id);
      if (!p || !p.current_selling_price) return sum;
      return sum + Number(p.current_selling_price) * Number(l.quantity || 0);
    }, 0);
  }, [lines, products]);

  const total = Math.max(
    0,
    subtotal - Number(discountAmount || 0) + Number(deliveryCharges || 0),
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
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      notify({
        title: "Order created",
        description: `${order.order_number} · ₹${order.total_amount}`,
        variant: "success",
      });
      resetForm();
      onOpenChange(false);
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
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!createMutation.isPending) {
          if (!nextOpen) resetForm();
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent className="max-w-2xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl">
        <DialogHeader className="border-b border-border px-6 py-4 pr-12">
          <DialogTitle className="text-[17px] font-extrabold text-foreground">
            New Order
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Enter customer orders received via WhatsApp, phone call, or manual entry.
          </DialogDescription>
        </DialogHeader>

        <form
          id={NEW_ORDER_FORM_ID}
          onSubmit={handleSubmit}
          className="max-h-[68vh] space-y-4 overflow-y-auto px-6 py-4"
        >
          {errorMsg ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              {errorMsg}
            </div>
          ) : null}

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5" ref={customerPickerRef}>
              <label
                htmlFor="new-order-customer-search"
                className="text-xs font-semibold text-foreground/80"
              >
                Customer *
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="new-order-customer-search"
                  type="text"
                  autoComplete="off"
                  value={
                    customerMenuOpen
                      ? customerSearch
                      : selectedCustomer
                        ? `${selectedCustomer.business_name} (${selectedCustomer.customer_code})`
                        : customerSearch
                  }
                  onFocus={() => {
                    setCustomerMenuOpen(true);
                    if (selectedCustomer) setCustomerSearch("");
                  }}
                  onChange={(e) => {
                    setCustomerSearch(e.target.value);
                    if (customerId) setCustomerId("");
                    setCustomerMenuOpen(true);
                  }}
                  placeholder={
                    customersQuery.isLoading
                      ? "Loading customers..."
                      : "Search customer name or code..."
                  }
                  className="flex h-10 w-full rounded-md border border-input bg-background pl-9 pr-14 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                />
                <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
                  {customerId || customerSearch ? (
                    <button
                      type="button"
                      aria-label="Clear customer"
                      onClick={() => {
                        setCustomerId("");
                        setCustomerSearch("");
                        setCustomerMenuOpen(true);
                      }}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label="Toggle customer list"
                    onClick={() => setCustomerMenuOpen((prev) => !prev)}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>

                {customerMenuOpen ? (
                  <div className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg">
                    {filteredCustomers.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-muted-foreground">
                        {customersQuery.isLoading
                          ? "Loading active customers..."
                          : "No matching active customer found."}
                      </div>
                    ) : (
                      filteredCustomers.map((c) => {
                        const isSelected = c.id === customerId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              handleCustomerChange(c.id);
                              setCustomerSearch(`${c.business_name} (${c.customer_code})`);
                              setCustomerMenuOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                              isSelected
                                ? "bg-primary text-primary-foreground"
                                : "text-foreground hover:bg-muted"
                            }`}
                          >
                            <span className="truncate font-medium">{c.business_name}</span>
                            <span
                              className={`ml-2 shrink-0 text-xs tabular-nums ${
                                isSelected
                                  ? "text-primary-foreground/80"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {c.customer_code}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                ) : null}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">Order Source *</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as OrderSource)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="phone_call">Phone Call</option>
                <option value="manual">Manual</option>
                <option value="web_portal">Web Portal</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">Delivery Date *</label>
              <Input
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">Delivery Window</label>
              <Input
                value={deliveryTime}
                onChange={(e) => setDeliveryTime(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-semibold text-foreground/80">Delivery Address *</label>
              <Input
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Enter delivery address"
                required
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-foreground">Order Items (Published Prices)</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setLines([...lines, { product_id: "", quantity: "1" }])}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Row
              </Button>
            </div>

            <div className="space-y-2.5">
              {lines.map((line, idx) => {
                const selected = products.find((p) => p.id === line.product_id);
                const lineTotal =
                  selected && selected.current_selling_price
                    ? Number(selected.current_selling_price) * Number(line.quantity || 0)
                    : 0;
                return (
                  <div key={idx} className="flex flex-wrap items-center gap-2">
                    <select
                      value={line.product_id}
                      onChange={(e) =>
                        setLines(
                          lines.map((item, i) =>
                            i === idx ? { ...item, product_id: e.target.value } : item,
                          ),
                        )
                      }
                      className="flex h-10 min-w-[180px] flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      <option value="">Select priced product...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.hindi_name}) — ₹{p.current_selling_price}/{p.base_unit}
                        </option>
                      ))}
                    </select>
                    <Input
                      type="number"
                      step="0.5"
                      min="0.1"
                      value={line.quantity}
                      onChange={(e) =>
                        setLines(
                          lines.map((item, i) =>
                            i === idx ? { ...item, quantity: e.target.value } : item,
                          ),
                        )
                      }
                      className="w-20"
                    />
                    <span className="w-12 text-xs text-muted-foreground">
                      {selected?.base_unit ?? "unit"}
                    </span>
                    <span className="w-20 text-right text-sm font-semibold tabular-nums">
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
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">Discount (₹)</label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">
                Delivery Charges (₹)
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={deliveryCharges}
                onChange={(e) => setDeliveryCharges(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as OrderPaymentMethod)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-foreground">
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
        </form>

        <DialogFooter className="items-center border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-between">
          <div className="text-base font-bold text-foreground tabular-nums">
            Total: ₹{total.toFixed(2)}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={createMutation.isPending}
              onClick={() => {
                resetForm();
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form={NEW_ORDER_FORM_ID} disabled={createMutation.isPending}>
              {createMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : (
                <>
                  <ShoppingCart className="h-4 w-4" />
                  Create Order
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
