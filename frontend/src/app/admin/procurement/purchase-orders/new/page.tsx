"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus, Sparkles, Sprout, Trash2 } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { addDaysBusinessISO } from "@/lib/utils";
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

function CreatePurchaseOrderContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialProductId = searchParams.get("product_id") ?? "";
  const initialDate = searchParams.get("date") ?? tomorrowISO();

  const [demandDate, setDemandDate] = React.useState(initialDate);
  const [collectionDate, setCollectionDate] = React.useState(initialDate);
  const [collectionTime, setCollectionTime] = React.useState("05:30 AM - 07:00 AM");
  const [farmerId, setFarmerId] = React.useState("");
  const [pickupAddress, setPickupAddress] = React.useState("");
  const [selectedProductForCandidates, setSelectedProductForCandidates] =
    React.useState(initialProductId);
  const [isManualStock, setIsManualStock] = React.useState(false);
  const [excessReason, setExcessReason] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [sendForConfirmation, setSendForConfirmation] = React.useState(true);
  const [showAllFarmers, setShowAllFarmers] = React.useState(false);
  const [lines, setLines] = React.useState<PoLineDraft[]>([
    {
      product_id: initialProductId,
      availability_id: null,
      required_quantity: "10",
      agreed_purchase_price: "20.00",
    },
  ]);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const selectedLineProductIds = React.useMemo(
    () =>
      Array.from(
        new Set(lines.map((l) => l.product_id).filter((id): id is string => Boolean(id)))
      ),
    [lines]
  );
  const shouldFilterFarmers = selectedLineProductIds.length > 0 && !showAllFarmers;

  const farmersQuery = useQuery({
    queryKey: [
      "procurement-farmers",
      shouldFilterFarmers ? selectedLineProductIds.join(",") : "all",
    ],
    queryFn: () =>
      farmersService.list({
        status: "active",
        product_ids: shouldFilterFarmers ? selectedLineProductIds : undefined,
        page_size: 100,
      }),
  });

  const productsQuery = useQuery({
    queryKey: ["procurement-products"],
    queryFn: () => productsService.list({ status: "active", page_size: 100 }),
  });

  const candidatesQuery = useQuery({
    queryKey: ["procurement-farmer-candidates", selectedProductForCandidates],
    queryFn: () => procurementService.getFarmerCandidates(selectedProductForCandidates),
    enabled: Boolean(selectedProductForCandidates),
  });

  const farmers = farmersQuery.data?.data ?? [];
  const products = productsQuery.data?.data ?? [];
  const candidates = candidatesQuery.data ?? [];

  const handleSelectFarmer = (id: string) => {
    setFarmerId(id);
    if (!id) return;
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
        0
      ),
    [lines]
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
      router.push(`/admin/procurement/purchase-orders/${po.id}`);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!farmerId) {
      setErrorMsg("Select a farmer first.");
      return;
    }
    createMutation.mutate();
  };

  return (
    <RouteGuard requiredPermissions={["procurement.manage"]}>
      <AppShell>
        <div className="space-y-6">
          <PageHeader
            kicker="Operations"
            icon={Sprout}
            title="Create Purchase Order"
            description="Review suggested farmers with available produce and issue a farmer purchase order."
            actions={
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/procurement/purchase-orders">
                  <ArrowLeft className="h-4 w-4" />
                  Back to Purchase Orders
                </Link>
              </Button>
            }
          />

          {errorMsg ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {errorMsg}
            </div>
          ) : null}

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Farmer Availability Candidates</CardTitle>
                <CardDescription>
                  Select a product to view farmers ranked by expected price and available quantity.
                </CardDescription>
              </div>
              <div className="w-full sm:w-72">
                <Select
                  value={selectedProductForCandidates || "__none__"}
                  onValueChange={(v) => setSelectedProductForCandidates(v === "__none__" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select product to inspect farmers..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Select product to inspect farmers...</SelectItem>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({p.hindi_name})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            {selectedProductForCandidates ? (
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Farmer</th>
                      <th className="py-2 pr-3 font-medium">Village / Pickup</th>
                      <th className="py-2 pr-3 font-medium">Remaining Avail</th>
                      <th className="py-2 pr-3 font-medium">Expected Price</th>
                      <th className="py-2 pr-3 font-medium">Channel</th>
                      <th className="py-2 text-right font-medium">Select</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {candidates.map((c) => (
                      <tr key={c.availability_id ?? `mapped-${c.farmer_id}`}>
                        <td className="py-2 pr-3">
                          <div className="flex flex-wrap items-center gap-1.5 font-medium">
                            {c.farmer_name}
                            {c.is_suggested ? (
                              <StatusBadge variant="success">
                                <Sparkles className="h-3 w-3" />
                                Suggested
                              </StatusBadge>
                            ) : c.is_mapped_supplier && !c.has_availability ? (
                              <StatusBadge variant="default">Mapped Supplier</StatusBadge>
                            ) : null}
                          </div>
                          <div className="text-xs text-muted-foreground">{c.farmer_code}</div>
                        </td>
                        <td className="py-2 pr-3 text-xs">
                          <div>
                            {c.village}, {c.district}
                          </div>
                          <div className="text-muted-foreground">{c.pickup_address}</div>
                        </td>
                        <td className="py-2 pr-3 font-medium">
                          {c.has_availability === false ? (
                            <span className="text-xs font-normal text-muted-foreground">
                              No availability logged
                            </span>
                          ) : (
                            <>
                              {c.remaining_available} {c.unit}{" "}
                              <span className="text-xs text-muted-foreground">
                                (of {c.available_quantity})
                              </span>
                            </>
                          )}
                        </td>
                        <td className="py-2 pr-3">₹{c.expected_purchase_price}</td>
                        <td className="py-2 pr-3 text-xs uppercase">{c.preferred_communication}</td>
                        <td className="py-2 text-right">
                          <Button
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
                        <td colSpan={6} className="py-4 text-center text-muted-foreground">
                          No mapped suppliers or availability listings found for this product.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </CardContent>
            ) : null}
          </Card>

          <form onSubmit={handleSubmit} className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Purchase Order Details</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium">Farmer</label>
                    {selectedLineProductIds.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setShowAllFarmers((prev) => !prev)}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        {showAllFarmers ? "Filter by selected products" : "Show all farmers"}
                      </button>
                    ) : null}
                  </div>
                  <Select
                    value={farmerId || "__none__"}
                    onValueChange={(v) => handleSelectFarmer(v === "__none__" ? "" : v)}
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder={
                          farmersQuery.isLoading
                            ? "Loading farmers..."
                            : "Select active farmer..."
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Select active farmer...</SelectItem>
                      {farmers.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.full_name} ({f.farmer_code} · {f.village})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {shouldFilterFarmers ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {farmersQuery.isLoading
                        ? "Filtering farmers for selected product(s)..."
                        : farmers.length > 0
                          ? `Showing ${farmers.length} farmer${farmers.length === 1 ? "" : "s"} supplying selected product${selectedLineProductIds.length === 1 ? "" : "s"}.`
                          : "No farmers are attached to all selected product(s). Attach products on the farmer profile or click \"Show all farmers\"."}
                    </p>
                  ) : null}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Customer Demand Date</label>
                  <Input
                    type="date"
                    value={demandDate}
                    onChange={(e) => setDemandDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Expected Collection Date</label>
                  <Input
                    type="date"
                    value={collectionDate}
                    onChange={(e) => setCollectionDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Collection Window</label>
                  <Input
                    value={collectionTime}
                    onChange={(e) => setCollectionTime(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">Pickup Address</label>
                  <Input
                    value={pickupAddress}
                    onChange={(e) => setPickupAddress(e.target.value)}
                    required
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">Products &amp; Agreed Purchase Prices</CardTitle>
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
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add Product
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {lines.map((line, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2">
                    <div className="min-w-[220px] flex-1">
                      <Select
                        value={line.product_id || "__none__"}
                        onValueChange={(v) => {
                          const nextProductId = v === "__none__" ? "" : v;
                          setLines(
                            lines.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    product_id: nextProductId,
                                    availability_id: null,
                                  }
                                : item
                            )
                          );
                          if (nextProductId && !selectedProductForCandidates) {
                            setSelectedProductForCandidates(nextProductId);
                          }
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select product..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Select product...</SelectItem>
                          {products.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name} ({p.hindi_name}) / {p.base_unit}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Input
                      type="number"
                      step="0.5"
                      min="0.1"
                      value={line.required_quantity}
                      onChange={(e) =>
                        setLines(
                          lines.map((item, i) =>
                            i === idx ? { ...item, required_quantity: e.target.value } : item
                          )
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
                            i === idx ? { ...item, agreed_purchase_price: e.target.value } : item
                          )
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

                <div className="space-y-2 border-t pt-3">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={isManualStock}
                      onChange={(e) => setIsManualStock(e.target.checked)}
                    />
                    Manual procurement for additional stock (not tied to current order shortage)
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium">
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

                <div className="flex items-center justify-between border-t pt-3">
                  <div className="text-lg font-bold">Total PO Amount: ₹{totalAmount.toFixed(2)}</div>
                  <Button type="submit" disabled={createMutation.isPending}>
                    {createMutation.isPending ? "Creating PO..." : "Create Purchase Order"}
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

export default function CreatePurchaseOrderPage() {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading...</div>}>
      <CreatePurchaseOrderContent />
    </React.Suspense>
  );
}
