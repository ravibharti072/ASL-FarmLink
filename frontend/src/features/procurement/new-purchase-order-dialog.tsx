"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Sparkles, Trash2 } from "lucide-react";

import { StatusBadge } from "@/components/ui/badge";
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
import { farmersService } from "@/services/farmers.service";
import { procurementService } from "@/services/procurement.service";
import { productsService } from "@/services/products.service";
import type { FarmerCandidate } from "@/types/procurement";

function tomorrowISO() {
  return addDaysBusinessISO(1);
}

interface PoLineDraft {
  product_id: string;
  availability_id: string | null;
  required_quantity: string;
  agreed_purchase_price: string;
}

interface NewPurchaseOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialDate?: string;
  initialProductId?: string;
}

const NEW_PO_FORM_ID = "new-purchase-order-modal-form";

export function NewPurchaseOrderDialog({
  open,
  onOpenChange,
  initialDate,
  initialProductId = "",
}: NewPurchaseOrderDialogProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const resolvedDate = initialDate || tomorrowISO();

  const [demandDate, setDemandDate] = React.useState(resolvedDate);
  const [collectionDate, setCollectionDate] = React.useState(resolvedDate);
  const [collectionTime, setCollectionTime] = React.useState("05:30 AM - 07:00 AM");
  const [farmerId, setFarmerId] = React.useState("");
  const [pickupAddress, setPickupAddress] = React.useState("");
  const [selectedProductForCandidates, setSelectedProductForCandidates] =
    React.useState(initialProductId);
  const [isManualStock, setIsManualStock] = React.useState(false);
  const [excessReason, setExcessReason] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [sendForConfirmation, setSendForConfirmation] = React.useState(true);
  const [lines, setLines] = React.useState<PoLineDraft[]>([
    {
      product_id: initialProductId,
      availability_id: null,
      required_quantity: "10",
      agreed_purchase_price: "20.00",
    },
  ]);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const resetForm = React.useCallback(
    (dateValue?: string, productIdValue?: string) => {
      const nextDate = dateValue || tomorrowISO();
      const nextProductId = productIdValue ?? "";
      setDemandDate(nextDate);
      setCollectionDate(nextDate);
      setCollectionTime("05:30 AM - 07:00 AM");
      setFarmerId("");
      setPickupAddress("");
      setSelectedProductForCandidates(nextProductId);
      setIsManualStock(false);
      setExcessReason("");
      setNotes("");
      setSendForConfirmation(true);
      setLines([
        {
          product_id: nextProductId,
          availability_id: null,
          required_quantity: "10",
          agreed_purchase_price: "20.00",
        },
      ]);
      setErrorMsg(null);
    },
    [],
  );

  React.useEffect(() => {
    if (open) {
      resetForm(initialDate, initialProductId);
    }
  }, [open, initialDate, initialProductId, resetForm]);

  const farmersQuery = useQuery({
    queryKey: ["procurement-farmers"],
    queryFn: () => farmersService.list({ status: "active", page_size: 100 }),
    enabled: open,
  });

  const productsQuery = useQuery({
    queryKey: ["procurement-products"],
    queryFn: () => productsService.list({ status: "active", page_size: 100 }),
    enabled: open,
  });

  const candidatesQuery = useQuery({
    queryKey: ["procurement-farmer-candidates", selectedProductForCandidates],
    queryFn: () => procurementService.getFarmerCandidates(selectedProductForCandidates),
    enabled: open && Boolean(selectedProductForCandidates),
  });

  const farmers = farmersQuery.data?.data ?? [];
  const products = productsQuery.data?.data ?? [];
  const candidates = candidatesQuery.data ?? [];

  const handleSelectFarmer = (id: string) => {
    setFarmerId(id);
    if (!id) {
      setPickupAddress("");
      return;
    }
    void farmersService.getDetail(id).then((f) => {
      setPickupAddress(f.pickup_address);
    });
  };

  const handlePickCandidate = (c: FarmerCandidate) => {
    setFarmerId(c.farmer_id);
    setPickupAddress(c.pickup_address);
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product_id === selectedProductForCandidates);
      const nextLine: PoLineDraft = {
        product_id: selectedProductForCandidates,
        availability_id: c.availability_id,
        required_quantity: Number(c.remaining_available) > 0 ? c.remaining_available : "1",
        agreed_purchase_price: c.expected_purchase_price,
      };
      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? nextLine : item));
      }
      return [...prev, nextLine];
    });
  };

  const totalAmount = React.useMemo(
    () =>
      lines.reduce(
        (sum, l) =>
          sum + Number(l.required_quantity || 0) * Number(l.agreed_purchase_price || 0),
        0,
      ),
    [lines],
  );

  const createMutation = useMutation({
    mutationFn: () =>
      procurementService.createPurchaseOrder({
        farmer_id: farmerId,
        demand_date: demandDate,
        expected_collection_date: collectionDate,
        expected_collection_time: collectionTime || null,
        pickup_address: pickupAddress || null,
        items: lines.filter((l) => l.product_id && Number(l.required_quantity) > 0),
        send_for_confirmation: sendForConfirmation,
        is_manual_stock: isManualStock,
        excess_purchase_reason: excessReason || null,
        notes: notes || null,
      }),
    onSuccess: (po) => {
      void queryClient.invalidateQueries({ queryKey: ["procurement-demand"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      notify({
        title: "Purchase order created",
        description: `${po.po_number} · ₹${po.total_amount}`,
        variant: "success",
      });
      resetForm(initialDate, initialProductId);
      onOpenChange(false);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!farmerId) {
      setErrorMsg("Please select a farmer.");
      return;
    }
    if (lines.every((l) => !l.product_id || Number(l.required_quantity) <= 0)) {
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
          if (!nextOpen) resetForm(initialDate, initialProductId);
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent className="max-w-2xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl">
        <DialogHeader className="border-b border-border px-6 py-4 pr-12">
          <DialogTitle className="text-[17px] font-extrabold text-foreground">
            New Purchase Order
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Allocate an active farmer and issue a purchase order for the selected demand date.
          </DialogDescription>
        </DialogHeader>

        <form
          id={NEW_PO_FORM_ID}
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

          <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-bold text-foreground">Farmer Availability Candidates</p>
                <p className="text-[11px] text-muted-foreground">
                  Pick a product to view farmers ranked by price and available quantity.
                </p>
              </div>
              <select
                value={selectedProductForCandidates}
                onChange={(e) => setSelectedProductForCandidates(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 sm:w-56"
              >
                <option value="">Inspect product candidates...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.hindi_name})
                  </option>
                ))}
              </select>
            </div>

            {selectedProductForCandidates ? (
              <div className="max-h-40 overflow-auto rounded-lg border border-border bg-background">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-left text-[11px] text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Farmer</th>
                      <th className="px-3 py-2 font-medium">Remaining</th>
                      <th className="px-3 py-2 font-medium">Price</th>
                      <th className="px-3 py-2 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {candidates.map((c) => (
                      <tr key={c.availability_id}>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5 font-medium">
                            {c.farmer_name}
                            {c.is_suggested ? (
                              <StatusBadge variant="success">
                                <Sparkles className="h-3 w-3" />
                                Suggested
                              </StatusBadge>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {c.farmer_code} · {c.village}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-medium">
                          {c.remaining_available} {c.unit}
                        </td>
                        <td className="px-3 py-2">₹{c.expected_purchase_price}</td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handlePickCandidate(c)}
                          >
                            Allocate
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {!candidatesQuery.isLoading && candidates.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-3 text-center text-muted-foreground">
                          No farmer availability listings found for this product.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">Farmer *</label>
              <select
                value={farmerId}
                onChange={(e) => handleSelectFarmer(e.target.value)}
                required
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <option value="">Select active farmer...</option>
                {farmers.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.full_name} ({f.farmer_code} · {f.village})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">
                Customer Demand Date *
              </label>
              <Input
                type="date"
                value={demandDate}
                onChange={(e) => setDemandDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">
                Expected Collection Date *
              </label>
              <Input
                type="date"
                value={collectionDate}
                onChange={(e) => setCollectionDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">Collection Window</label>
              <Input
                value={collectionTime}
                onChange={(e) => setCollectionTime(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-semibold text-foreground/80">Pickup Address *</label>
              <Input
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
                placeholder="Enter pickup address"
                required
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-foreground">
                Products &amp; Agreed Purchase Prices
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setLines([
                    ...lines,
                    {
                      product_id: "",
                      availability_id: null,
                      required_quantity: "1",
                      agreed_purchase_price: "0.00",
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add Product
              </Button>
            </div>

            <div className="space-y-2.5">
              {lines.map((line, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2">
                  <select
                    value={line.product_id}
                    onChange={(e) =>
                      setLines(
                        lines.map((item, i) =>
                          i === idx
                            ? { ...item, product_id: e.target.value, availability_id: null }
                            : item,
                        ),
                      )
                    }
                    className="flex h-10 min-w-[180px] flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    <option value="">Select product...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.hindi_name}) / {p.base_unit}
                      </option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={line.required_quantity}
                    onChange={(e) =>
                      setLines(
                        lines.map((item, i) =>
                          i === idx ? { ...item, required_quantity: e.target.value } : item,
                        ),
                      )
                    }
                    className="w-24"
                    placeholder="Qty"
                  />
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={line.agreed_purchase_price}
                    onChange={(e) =>
                      setLines(
                        lines.map((item, i) =>
                          i === idx ? { ...item, agreed_purchase_price: e.target.value } : item,
                        ),
                      )
                    }
                    className="w-28"
                    placeholder="₹ Price"
                  />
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
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={isManualStock}
                onChange={(e) => setIsManualStock(e.target.checked)}
              />
              Manual procurement for additional stock (not tied to current order shortage)
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={sendForConfirmation}
                onChange={(e) => setSendForConfirmation(e.target.checked)}
              />
              Mark as Awaiting Farmer Confirmation immediately
            </label>
            <Input
              placeholder="Excess purchase reason (required if exceeding customer demand)"
              value={excessReason}
              onChange={(e) => setExcessReason(e.target.value)}
            />
            <Input
              placeholder="Notes for collection / farmer"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </form>

        <DialogFooter className="items-center border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-between">
          <div className="text-base font-bold text-foreground tabular-nums">
            Total: ₹{totalAmount.toFixed(2)}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={createMutation.isPending}
              onClick={() => {
                resetForm(initialDate, initialProductId);
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form={NEW_PO_FORM_ID} disabled={createMutation.isPending}>
              {createMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating PO...
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Create Purchase Order
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
