"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { procurementService } from "@/services/procurement.service";

export default function PurchaseOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("procurement.manage");
  const queryClient = useQueryClient();

  const poQuery = useQuery({
    queryKey: ["purchase-order-detail", params.id],
    queryFn: () => procurementService.getPurchaseOrder(params.id),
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

  const responseMutation = useMutation({
    mutationFn: (response: "accepted" | "partially_accepted" | "rejected") =>
      procurementService.recordFarmerResponse(params.id, {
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
      queryClient.invalidateQueries({ queryKey: ["purchase-order-detail", params.id] });
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["procurement-demand"] });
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
    }) => procurementService.transitionPurchaseOrder(params.id, vars),
    onSuccess: () => {
      setErrorMsg(null);
      setCancelReason("");
      queryClient.invalidateQueries({ queryKey: ["purchase-order-detail", params.id] });
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const copyMessage = (lang: "en" | "hi", text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedLang(lang);
    setTimeout(() => setCopiedLang(null), 2000);
  };

  return (
    <RouteGuard
      requiredPermissions={["procurement.read"]}
      allowedCategories={["platform_admin", "internal_staff"]}
    >
      <AppShell>
        <div className="space-y-6">
          {errorMsg ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {errorMsg}
            </div>
          ) : null}

          {po ? (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-2xl font-bold tracking-tight">{po.po_number}</h1>
                    <StatusBadge>{po.status.replace(/_/g, " ")}</StatusBadge>
                    <StatusBadge variant="neutral">
                      {po.farmer_response.replace(/_/g, " ")}
                    </StatusBadge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {po.farmer_name} ({po.farmer_code}) · {po.farmer_mobile} ·{" "}
                    {po.preferred_communication.toUpperCase()}
                  </p>
                </div>

                {canManage ? (
                  <div className="flex flex-wrap gap-2">
                    {po.status === "draft" ? (
                      <Button
                        size="sm"
                        variant="outline"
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
                        onClick={() => transitionMutation.mutate({ to_status: "received" })}
                      >
                        Mark Received
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {po.margin_warning ? (
                <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Margin Warning: {po.margin_warning}</span>
                </div>
              ) : null}

              <div className="grid gap-6 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Collection &amp; Pickup</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div>
                      <span className="text-muted-foreground">Demand Date:</span> {po.demand_date}
                    </div>
                    <div>
                      <span className="text-muted-foreground">Expected Collection:</span>{" "}
                      {po.expected_collection_date} {po.expected_collection_time ?? ""}
                    </div>
                    <div>
                      <span className="text-muted-foreground">Pickup Address:</span>{" "}
                      {po.pickup_address}
                    </div>
                    <div className="border-t pt-2 text-base font-bold">
                      Total Amount: ₹{po.total_amount}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">WhatsApp / Call Message Templates</CardTitle>
                    <CardDescription>
                      Copy and send the Hindi or English purchase order to the farmer.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="rounded-md bg-muted/50 p-2.5 text-xs whitespace-pre-line">
                      {po.whatsapp_message_hi}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyMessage("hi", po.whatsapp_message_hi)}
                      >
                        {copiedLang === "hi" ? (
                          <Check className="mr-1.5 h-3.5 w-3.5" />
                        ) : (
                          <Copy className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Copy Hindi Message
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyMessage("en", po.whatsapp_message_en)}
                      >
                        {copiedLang === "en" ? (
                          <Check className="mr-1.5 h-3.5 w-3.5" />
                        ) : (
                          <Copy className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Copy English Message
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Ordered Items</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Product</th>
                        <th className="py-2 pr-3 font-medium">Required</th>
                        <th className="py-2 pr-3 font-medium">Confirmed</th>
                        <th className="py-2 pr-3 font-medium">Agreed Price</th>
                        <th className="py-2 font-medium">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {po.items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 pr-3 font-medium">
                            {item.product_name} ({item.hindi_name})
                          </td>
                          <td className="py-2 pr-3">
                            {item.required_quantity} {item.unit}
                          </td>
                          <td className="py-2 pr-3">
                            {canManage &&
                            ["draft", "awaiting_confirmation", "partially_confirmed"].includes(
                              po.status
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
                              `${item.confirmed_quantity ?? "—"} ${item.unit}`
                            )}
                          </td>
                          <td className="py-2 pr-3">₹{item.agreed_purchase_price}</td>
                          <td className="py-2 font-semibold">₹{item.line_total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              {canManage &&
              ["draft", "awaiting_confirmation", "partially_confirmed"].includes(po.status) ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Record Farmer Confirmation</CardTitle>
                    <CardDescription>
                      Record responses received over WhatsApp or phone call.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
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
                  </CardContent>
                </Card>
              ) : null}

              <div className="grid gap-6 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Status History</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {po.status_history.map((h) => (
                      <div key={h.id} className="flex justify-between border-b pb-1.5">
                        <span>
                          <strong>{h.to_status}</strong>
                          {h.reason ? ` — ${h.reason}` : ""}
                        </span>
                        <span className="text-muted-foreground">
                          {new Date(h.created_at).toLocaleString("en-IN")}
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                {canManage && !["received", "cancelled"].includes(po.status) ? (
                  <Card className="border-destructive/30">
                    <CardHeader>
                      <CardTitle className="text-base text-destructive">
                        Cancel Purchase Order
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <Input
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Cancellation reason (required)"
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
                    </CardContent>
                  </Card>
                ) : null}
              </div>
            </>
          ) : (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                {poQuery.isLoading ? "Loading purchase order..." : "Purchase order not found."}
              </CardContent>
            </Card>
          )}
        </div>
      </AppShell>
    </RouteGuard>
  );
}
