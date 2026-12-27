"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  History,
  MapPin,
  MessageSquare,
  Package,
  Truck,
  X,
} from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { procurementService } from "@/services/procurement.service";

interface PurchaseOrderDetailDialogProps {
  purchaseOrderId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function poVariant(status: string): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (status === "confirmed" || status === "received") return "success";
  if (status === "cancelled") return "destructive";
  if (status === "awaiting_confirmation" || status === "partially_confirmed") return "warning";
  return "default";
}

export function PurchaseOrderDetailDialog({
  purchaseOrderId,
  open,
  onOpenChange,
}: PurchaseOrderDetailDialogProps) {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("procurement.manage");
  const queryClient = useQueryClient();

  const poQuery = useQuery({
    queryKey: ["purchase-order-detail", purchaseOrderId],
    queryFn: () => procurementService.getPurchaseOrder(purchaseOrderId!),
    enabled: Boolean(open && purchaseOrderId),
  });

  const [partialQtys, setPartialQtys] = React.useState<Record<string, string>>({});
  const [responseNotes, setResponseNotes] = React.useState("");
  const [cancelReason, setCancelReason] = React.useState("");
  const [copiedLang, setCopiedLang] = React.useState<"en" | "hi" | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const po = poQuery.data;

  React.useEffect(() => {
    if (po) {
      const next: Record<string, string> = {};
      for (const item of po.items) {
        next[item.id] = item.confirmed_quantity ?? item.required_quantity;
      }
      setPartialQtys(next);
    }
  }, [po]);

  React.useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      setResponseNotes("");
      setCancelReason("");
      setCopiedLang(null);
    }
  }, [open]);

  const refresh = () => {
    if (purchaseOrderId) {
      void queryClient.invalidateQueries({ queryKey: ["purchase-order-detail", purchaseOrderId] });
    }
    void queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
    void queryClient.invalidateQueries({ queryKey: ["procurement-demand"] });
  };

  const responseMutation = useMutation({
    mutationFn: (response: "accepted" | "partially_accepted" | "rejected") =>
      procurementService.recordFarmerResponse(purchaseOrderId!, {
        response,
        item_confirmations:
          response === "partially_accepted" && po
            ? po.items.map((item) => ({
                item_id: item.id,
                confirmed_quantity: partialQtys[item.id] ?? item.required_quantity,
              }))
            : [],
        notes: responseNotes || null,
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setResponseNotes("");
      refresh();
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const transitionMutation = useMutation({
    mutationFn: (vars: {
      to_status:
        | "awaiting_confirmation"
        | "confirmed"
        | "ready_for_collection"
        | "received"
        | "cancelled";
      reason?: string;
    }) => procurementService.transitionPurchaseOrder(purchaseOrderId!, vars),
    onSuccess: () => {
      setErrorMsg(null);
      setCancelReason("");
      refresh();
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const copyMessage = (lang: "en" | "hi", text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedLang(lang);
    window.setTimeout(() => setCopiedLang(null), 2000);
  };

  const canRecordResponse =
    Boolean(po) &&
    canManage &&
    ["draft", "awaiting_confirmation", "partially_confirmed"].includes(po!.status);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideCloseButton
        className="flex max-h-[88vh] max-w-5xl flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
      >
        <DialogHeader className="border-b border-border bg-card px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-[19px] font-extrabold tracking-tight text-foreground">
                  {po ? po.po_number : "Purchase Order Details"}
                </DialogTitle>
                {po ? (
                  <>
                    <StatusBadge variant={poVariant(po.status)}>
                      {po.status.replace(/_/g, " ")}
                    </StatusBadge>
                    <StatusBadge variant="neutral">
                      {po.farmer_response.replace(/_/g, " ")}
                    </StatusBadge>
                  </>
                ) : null}
              </div>
              <DialogDescription className="mt-1 text-xs text-muted-foreground">
                {po
                  ? `${po.farmer_name} (${po.farmer_code}) · ${po.farmer_mobile} · ${po.preferred_communication.toUpperCase()}`
                  : "Review pickup schedule, ordered produce, and status history."}
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {po && canManage ? (
                <>
                  {po.status === "draft" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={transitionMutation.isPending}
                      onClick={() =>
                        transitionMutation.mutate({ to_status: "awaiting_confirmation" })
                      }
                    >
                      Send for Confirmation
                    </Button>
                  ) : null}
                  {po.status === "confirmed" || po.status === "partially_confirmed" ? (
                    <Button
                      size="sm"
                      disabled={transitionMutation.isPending}
                      onClick={() =>
                        transitionMutation.mutate({ to_status: "ready_for_collection" })
                      }
                    >
                      Mark Ready for Collection
                    </Button>
                  ) : null}
                  {po.status === "ready_for_collection" ? (
                    <Button
                      size="sm"
                      disabled={transitionMutation.isPending}
                      onClick={() => transitionMutation.mutate({ to_status: "received" })}
                    >
                      Mark Received
                    </Button>
                  ) : null}
                </>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close dialog"
                onClick={() => onOpenChange(false)}
                className="h-[34px] w-[34px] rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto bg-muted/20 px-6 py-5">
          {errorMsg ? (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
              {errorMsg}
            </div>
          ) : null}

          {poQuery.isLoading ? (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Skeleton className="h-36 rounded-2xl" />
                <Skeleton className="h-36 rounded-2xl" />
              </div>
              <Skeleton className="h-44 rounded-2xl" />
            </div>
          ) : po ? (
            <>
              {po.margin_warning ? (
                <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Margin Warning: {po.margin_warning}</span>
                </div>
              ) : null}

              <div className="grid gap-4 md:grid-cols-2">
                <Card className="rounded-2xl p-5 shadow-sm">
                  <div className="mb-3 flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Truck className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-foreground">Collection &amp; Pickup</h3>
                      <p className="text-xs text-muted-foreground">Schedule and pickup address</p>
                    </div>
                  </div>
                  <div className="space-y-2 text-[13px]">
                    <div className="flex items-center gap-2 text-foreground">
                      <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="text-muted-foreground">Demand Date:</span>
                      <span className="font-medium tabular-nums">{po.demand_date}</span>
                    </div>
                    <div className="flex items-center gap-2 text-foreground">
                      <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="text-muted-foreground">Expected Collection:</span>
                      <span className="font-medium tabular-nums">
                        {po.expected_collection_date} {po.expected_collection_time ?? ""}
                      </span>
                    </div>
                    <div className="flex items-start gap-2 text-foreground">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="text-muted-foreground">Pickup:</span>
                      <span className="font-medium">{po.pickup_address}</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-sm font-bold">
                      <span>Total Amount</span>
                      <span className="tabular-nums text-primary">₹{po.total_amount}</span>
                    </div>
                  </div>
                </Card>

                <Card className="rounded-2xl p-5 shadow-sm">
                  <div className="mb-3 flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <MessageSquare className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-foreground">
                        WhatsApp / Call Message Templates
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Copy and send the Hindi or English PO to the farmer.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div className="whitespace-pre-line rounded-xl border border-border bg-muted/40 p-3 text-xs leading-relaxed text-foreground">
                      {po.whatsapp_message_hi}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyMessage("hi", po.whatsapp_message_hi)}
                      >
                        {copiedLang === "hi" ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy Hindi Message
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyMessage("en", po.whatsapp_message_en)}
                      >
                        {copiedLang === "en" ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy English Message
                      </Button>
                    </div>
                  </div>
                </Card>
              </div>

              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
                  <Package className="h-4 w-4 text-primary" />
                  <h3 className="text-sm font-bold text-foreground">Ordered Items</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-5 py-2.5">Product</th>
                        <th className="px-4 py-2.5">Required</th>
                        <th className="px-4 py-2.5">Confirmed</th>
                        <th className="px-4 py-2.5">Agreed Price</th>
                        <th className="px-5 py-2.5 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {po.items.map((item) => (
                        <tr key={item.id} className="transition-colors hover:bg-muted/30">
                          <td className="px-5 py-3 font-medium text-foreground">
                            {item.product_name}{" "}
                            <span className="text-muted-foreground">({item.hindi_name})</span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                            {item.required_quantity} {item.unit}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                            {canRecordResponse ? (
                              <Input
                                type="number"
                                step="0.5"
                                min="0"
                                max={item.required_quantity}
                                value={partialQtys[item.id] ?? item.required_quantity}
                                onChange={(e) =>
                                  setPartialQtys({ ...partialQtys, [item.id]: e.target.value })
                                }
                                className="h-8 w-24 tabular-nums"
                              />
                            ) : (
                              <span className="font-medium text-foreground">
                                {item.confirmed_quantity ?? "—"} {item.unit}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 tabular-nums text-foreground">
                            ₹{item.agreed_purchase_price}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-foreground">
                            ₹{item.line_total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              {canRecordResponse ? (
                <Card className="rounded-2xl p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-foreground">Record Farmer Confirmation</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Record responses received over WhatsApp or phone call.
                  </p>
                  <div className="mt-3 space-y-3">
                    <Input
                      value={responseNotes}
                      onChange={(e) => setResponseNotes(e.target.value)}
                      placeholder="Farmer response notes (e.g. Confirmed for 5:30 AM pickup)"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() => responseMutation.mutate("accepted")}
                        disabled={responseMutation.isPending}
                      >
                        Accepted (Full)
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => responseMutation.mutate("partially_accepted")}
                        disabled={responseMutation.isPending}
                      >
                        Partially Accepted (Use Confirmed Qtys Above)
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => responseMutation.mutate("rejected")}
                        disabled={responseMutation.isPending}
                      >
                        Rejected
                      </Button>
                    </div>
                  </div>
                </Card>
              ) : null}

              <div className="grid gap-4 md:grid-cols-2">
                <Card className="rounded-2xl p-5 shadow-sm">
                  <div className="mb-3 flex items-center gap-2">
                    <History className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-bold text-foreground">Status History</h3>
                  </div>
                  <div className="space-y-2 text-xs">
                    {po.status_history.map((h) => (
                      <div
                        key={h.id}
                        className="flex items-center justify-between gap-2 border-b border-border/70 pb-2 last:border-0 last:pb-0"
                      >
                        <span className="text-foreground">
                          <strong className="capitalize">{h.to_status.replace(/_/g, " ")}</strong>
                          {h.reason ? ` — ${h.reason}` : ""}
                        </span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {new Date(h.created_at).toLocaleString("en-IN")}
                        </span>
                      </div>
                    ))}
                  </div>
                </Card>

                {canManage && !["received", "cancelled"].includes(po.status) ? (
                  <Card className="rounded-2xl border-destructive/30 p-5 shadow-sm">
                    <h3 className="text-sm font-bold text-destructive">Cancel Purchase Order</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Provide a reason to cancel this purchase order.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Input
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Cancellation reason (required)"
                        className="flex-1"
                      />
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={!cancelReason.trim() || transitionMutation.isPending}
                        onClick={() =>
                          transitionMutation.mutate({
                            to_status: "cancelled",
                            reason: cancelReason,
                          })
                        }
                      >
                        Cancel PO
                      </Button>
                    </div>
                  </Card>
                ) : null}
              </div>
            </>
          ) : (
            <Card className="rounded-2xl p-8 text-center text-sm text-muted-foreground">
              Purchase order not found.
            </Card>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
