"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FarmerPortalShell, useFarmerLang } from "@/features/farmer-portal/farmer-portal-shell";
import { packingService } from "@/services/packing.service";
import { farmerPortalService } from "@/services/whatsapp.service";
import type { PurchaseOrderDetail } from "@/types/procurement";

export default function FarmerPortalOrdersPage() {
  const [lang, setLang] = useFarmerLang();
  const queryClient = useQueryClient();
  const [selectedPoId, setSelectedPoId] = React.useState<string | null>(null);
  const [partialQtys, setPartialQtys] = React.useState<Record<string, string>>({});
  const [respondError, setRespondError] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState("");
  const [tab, setTab] = React.useState<"active" | "previous">("active");

  const posQuery = useQuery({
    queryKey: ["farmer-portal-pos"],
    queryFn: () => farmerPortalService.listPurchaseOrders(),
  });

  const packingTasksQuery = useQuery({
    queryKey: ["farmer-portal-packing-tasks"],
    queryFn: () => packingService.listFarmerPortalTasks(),
  });

  const packagingBalancesQuery = useQuery({
    queryKey: ["farmer-portal-packaging-balances"],
    queryFn: () => packingService.listFarmerPortalPackagingBalances(),
  });

  const markPackedMutation = useMutation({
    mutationFn: (taskId: string) => packingService.markFarmerPortalTaskPacked(taskId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["farmer-portal-packing-tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["farmer-portal-packaging-balances"] });
    },
  });

  const detailQuery = useQuery({
    queryKey: ["farmer-portal-po-detail", selectedPoId],
    queryFn: () => farmerPortalService.getPurchaseOrder(selectedPoId!),
    enabled: Boolean(selectedPoId),
  });

  const detail: PurchaseOrderDetail | undefined = detailQuery.data;

  React.useEffect(() => {
    if (detail) {
      const next: Record<string, string> = {};
      for (const item of detail.items) {
        next[item.id] = item.confirmed_quantity ?? item.required_quantity;
      }
      setPartialQtys(next);
    }
  }, [detail]);

  const respondMutation = useMutation({
    mutationFn: (vars: {
      poId: string;
      response: "accepted" | "partially_accepted" | "rejected";
    }) =>
      farmerPortalService.respondToPurchaseOrder(vars.poId, {
        response: vars.response,
        item_confirmations:
          vars.response === "partially_accepted" && detail
            ? detail.items.map((item) => ({
                item_id: item.id,
                confirmed_quantity: partialQtys[item.id] ?? item.required_quantity,
              }))
            : [],
        notes: notes || null,
      }),
    onSuccess: () => {
      setRespondError(null);
      setNotes("");
      queryClient.invalidateQueries({ queryKey: ["farmer-portal-pos"] });
      queryClient.invalidateQueries({ queryKey: ["farmer-portal-po-detail", selectedPoId] });
    },
    onError: (err: Error) => setRespondError(err.message),
  });

  const allPos = posQuery.data ?? [];
  const activePos = allPos.filter((p) =>
    ["draft", "awaiting_confirmation", "confirmed", "partially_confirmed", "ready_for_collection"].includes(
      p.status
    )
  );
  const previousPos = allPos.filter((p) => ["received", "cancelled"].includes(p.status));
  const displayed = tab === "active" ? activePos : previousPos;

  return (
    <FarmerPortalShell lang={lang} onToggleLang={() => setLang(lang === "hi" ? "en" : "hi")}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {lang === "hi" ? "मेरे खरीद ऑर्डर" : "My Purchase Orders"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {lang === "hi"
                ? "मांगे गए उत्पाद, मात्रा, मूल्य और संग्रह समय देखें तथा पुष्टि करें।"
                : "Review requested products, agreed prices, collection dates, and confirm orders."}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={tab === "active" ? "default" : "outline"}
              onClick={() => setTab("active")}
            >
              {lang === "hi" ? `सक्रिय (${activePos.length})` : `Active (${activePos.length})`}
            </Button>
            <Button
              size="sm"
              variant={tab === "previous" ? "default" : "outline"}
              onClick={() => setTab("previous")}
            >
              {lang === "hi"
                ? `पिछले (${previousPos.length})`
                : `Previous (${previousPos.length})`}
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            {displayed.map((po) => (
              <Card
                key={po.id}
                className={selectedPoId === po.id ? "border-primary" : undefined}
              >
                <CardContent className="flex items-center justify-between p-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{po.po_number}</span>
                      <StatusBadge>{po.status.replace(/_/g, " ")}</StatusBadge>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {lang === "hi" ? "संग्रह तिथि:" : "Collection:"} {po.expected_collection_date}{" "}
                      · {po.item_count} {lang === "hi" ? "उत्पाद" : "item(s)"}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="font-bold">₹{po.total_amount}</div>
                    <Button size="sm" variant="outline" onClick={() => setSelectedPoId(po.id)}>
                      {lang === "hi" ? "देखें" : "View"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
            {!posQuery.isLoading && displayed.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  {lang === "hi" ? "कोई खरीद ऑर्डर उपलब्ध नहीं है।" : "No purchase orders found."}
                </CardContent>
              </Card>
            ) : null}
          </div>

          {detail ? (
            <Card className="h-fit">
              <CardHeader>
                <CardTitle className="text-base">
                  {detail.po_number} — {lang === "hi" ? "ऑर्डर विवरण" : "Order Details"}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="text-xs text-muted-foreground">
                  {lang === "hi" ? "संग्रह तिथि एवं समय:" : "Collection:"}{" "}
                  <strong className="text-foreground">
                    {detail.expected_collection_date} {detail.expected_collection_time ?? ""}
                  </strong>
                  <br />
                  {lang === "hi" ? "पिकअप पता:" : "Pickup:"} {detail.pickup_address}
                </div>

                <div className="divide-y rounded-md border">
                  {detail.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                      <div>
                        <div className="font-medium">
                          {lang === "hi" ? item.hindi_name : item.product_name}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          ₹{item.agreed_purchase_price} / {item.unit} ·{" "}
                          {lang === "hi" ? "मांगी गई मात्रा:" : "Req:"} {item.required_quantity}{" "}
                          {item.unit}
                        </div>
                      </div>
                      {["draft", "awaiting_confirmation", "partially_confirmed"].includes(
                        detail.status
                      ) ? (
                        <Input
                          type="number"
                          step="0.5"
                          min="0"
                          max={item.required_quantity}
                          value={partialQtys[item.id] ?? item.required_quantity}
                          onChange={(e) =>
                            setPartialQtys({ ...partialQtys, [item.id]: e.target.value })
                          }
                          className="w-24"
                        />
                      ) : (
                        <div className="font-semibold">₹{item.line_total}</div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex justify-between font-bold">
                  <span>{lang === "hi" ? "कुल राशि" : "Total Amount"}</span>
                  <span>₹{detail.total_amount}</span>
                </div>

                {["draft", "awaiting_confirmation", "partially_confirmed"].includes(
                  detail.status
                ) ? (
                  <div className="space-y-3 border-t pt-3">
                    <Input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={
                        lang === "hi" ? "टिप्पणी (वैकल्पिक)" : "Notes (optional)"
                      }
                    />
                    {respondError ? (
                      <p role="alert" className="text-xs text-destructive">
                        {respondError}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() =>
                          respondMutation.mutate({ poId: detail.id, response: "accepted" })
                        }
                        disabled={respondMutation.isPending}
                      >
                        {lang === "hi" ? "स्वीकार करें" : "Accept Order"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          respondMutation.mutate({
                            poId: detail.id,
                            response: "partially_accepted",
                          })
                        }
                        disabled={respondMutation.isPending}
                      >
                        {lang === "hi" ? "आंशिक स्वीकार" : "Partial Accept"}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() =>
                          respondMutation.mutate({ poId: detail.id, response: "rejected" })
                        }
                        disabled={respondMutation.isPending}
                      >
                        {lang === "hi" ? "अस्वीकार" : "Reject"}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        {/* Slice 3: Farmer Packing Tasks & Held Packaging Materials */}
        {(packagingBalancesQuery.data?.length ?? 0) > 0 ||
        (packingTasksQuery.data?.length ?? 0) > 0 ? (
          <div className="space-y-4">
            {(packagingBalancesQuery.data?.length ?? 0) > 0 ? (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    {lang === "hi"
                      ? "मेरे पास पैकिंग सामग्री"
                      : "Packaging Materials Held by Me"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {(packagingBalancesQuery.data ?? []).map((b) => (
                    <div
                      key={b.material_id}
                      className="rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-sm"
                    >
                      <span className="font-medium">{b.material_name}:</span>{" "}
                      <span className="font-semibold tabular-nums">
                        {b.quantity_held} {b.unit}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : null}

            {(packingTasksQuery.data?.length ?? 0) > 0 ? (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    {lang === "hi" ? "मेरे पैकिंग कार्य" : "My Packing Tasks"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {(packingTasksQuery.data ?? []).map((task) => {
                    const canMarkPacked =
                      task.status === "materials_issued" || task.status === "packing";
                    return (
                      <div
                        key={task.id}
                        className="rounded-xl border border-border p-3.5 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-mono text-sm font-semibold">
                            {task.task_code}
                            {task.order_number ? ` • ${task.order_number}` : ""}
                          </div>
                          <StatusBadge
                            variant={
                              task.status === "packed" || task.status === "dispatched"
                                ? "success"
                                : "warning"
                            }
                          >
                            {task.status.replace(/_/g, " ")}
                          </StatusBadge>
                        </div>
                        <ul className="space-y-1 text-sm text-muted-foreground">
                          {task.items.map((item) => (
                            <li key={item.id}>
                              •{" "}
                              <span className="font-medium text-foreground">
                                {lang === "hi"
                                  ? item.hindi_name_snapshot
                                  : item.product_name_snapshot}
                              </span>
                              : {item.target_quantity} {item.unit} ({item.pack_count}{" "}
                              {lang === "hi" ? "पैक" : "packs"})
                              {item.pack_label ? ` — ${item.pack_label}` : ""}
                            </li>
                          ))}
                        </ul>
                        {canMarkPacked ? (
                          <Button
                            size="sm"
                            disabled={markPackedMutation.isPending}
                            onClick={() => markPackedMutation.mutate(task.id)}
                          >
                            {lang === "hi" ? "पैकिंग पूरी हो गई" : "Mark Packed"}
                          </Button>
                        ) : null}
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}
      </div>
    </FarmerPortalShell>
  );
}
