"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  Truck,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { DocumentsPanel } from "@/components/shared/documents-panel";
import { KpiCard } from "@/components/shared/kpi-card";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { apiClient } from "@/services/api-client";

interface DeliveryStop {
  id: string;
  stop_sequence: number;
  contact_name: string;
  contact_phone: string | null;
  address_snapshot: string;
  status: string;
  recipient_name?: string | null;
  pod_notes?: string | null;
}

interface DeliveryRoute {
  id: string;
  route_code: string;
  delivery_date: string;
  vehicle_number: string | null;
  status: string;
  stops: DeliveryStop[];
}

function stopBadgeVariant(status: string): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (status === "delivered") return "success";
  if (status === "out_for_delivery") return "warning";
  if (status === "failed") return "destructive";
  return "neutral";
}

function DriverPortalContent() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const [recipientByStop, setRecipientByStop] = React.useState<Record<string, string>>({});
  const [notesByStop, setNotesByStop] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);

  const routesQ = useQuery({
    queryKey: ["driver", "my-routes"],
    queryFn: () => apiClient.get<DeliveryRoute[]>("/dispatch/driver/my-routes"),
  });

  const stopMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "out_for_delivery" | "delivered" | "failed" }) =>
      apiClient.patch(`/dispatch/stops/${id}/status`, {
        status,
        recipient_name: recipientByStop[id]?.trim() || undefined,
        pod_notes: notesByStop[id]?.trim() || undefined,
      }),
    onSuccess: (_data, vars) => {
      setError(null);
      qc.invalidateQueries({ queryKey: ["driver", "my-routes"] });
      notify({
        variant: vars.status === "failed" ? "destructive" : "success",
        title:
          vars.status === "delivered"
            ? "Stop marked delivered"
            : vars.status === "failed"
              ? "Stop marked failed"
              : "Stop updated",
        description: `Status set to ${vars.status.replaceAll("_", " ")}.`,
      });
    },
    onError: (err: Error) => {
      setError(err.message);
      notify({
        variant: "destructive",
        title: "Failed to update stop",
        description: err.message,
      });
    },
  });

  const routes = React.useMemo(() => routesQ.data ?? [], [routesQ.data]);

  const stats = React.useMemo(() => {
    let delivered = 0;
    let pending = 0;
    let failed = 0;
    for (const r of routes) {
      for (const s of r.stops) {
        if (s.status === "delivered") delivered += 1;
        else if (s.status === "failed") failed += 1;
        else pending += 1;
      }
    }
    return { totalRoutes: routes.length, delivered, pending, failed };
  }, [routes]);

  const handleMarkFailed = (stopId: string) => {
    if (!notesByStop[stopId]?.trim()) {
      setError("Please enter a reason in the POD / Issue Note field before marking a stop failed.");
      return;
    }
    setError(null);
    stopMut.mutate({ id: stopId, status: "failed" });
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          title="Driver Portal"
          description="Your assigned delivery routes, navigation, calls, and proof-of-delivery updates."
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Assigned Routes" value={stats.totalRoutes} icon={Truck} variant="hero" />
          <KpiCard label="Delivered Stops" value={stats.delivered} icon={CheckCircle2} theme="green" />
          <KpiCard label="Pending Stops" value={stats.pending} icon={Clock} theme="amber" />
          <KpiCard
            label="Failed Stops"
            value={stats.failed}
            icon={AlertTriangle}
            theme="red"
            valueClassName={stats.failed > 0 ? "text-destructive" : undefined}
          />
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs font-medium text-destructive"
          >
            {error}
          </p>
        ) : null}

        {routes.map((route) => {
          const totalStops = route.stops.length;
          const deliveredStops = route.stops.filter((s) => s.status === "delivered").length;
          const progressPct = totalStops > 0 ? Math.round((deliveredStops / totalStops) * 100) : 0;

          return (
            <Card key={route.id} className="overflow-hidden">
              <CardHeader className="flex flex-col gap-3 border-b bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Truck className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="font-mono text-base font-extrabold">
                        {route.route_code}
                      </CardTitle>
                      <StatusBadge variant="neutral" className="capitalize">
                        {route.status.replaceAll("_", " ")}
                      </StatusBadge>
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Calendar className="h-3.5 w-3.5" />
                        {route.delivery_date}
                      </span>
                      <span>Vehicle: {route.vehicle_number ?? "Unassigned"}</span>
                    </p>
                  </div>
                </div>

                <div className="flex min-w-[160px] flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-muted-foreground">Route Progress</span>
                    <span className="font-bold tabular-nums text-foreground">
                      {deliveredStops}/{totalStops}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        progressPct === 100 ? "bg-success" : "bg-primary",
                      )}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-3 bg-muted/15 p-4">
                {route.stops.map((stop) => {
                  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.address_snapshot)}`;
                  const isClosed = stop.status === "delivered";

                  return (
                    <div
                      key={stop.id}
                      className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className={cn(
                              "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums",
                              stop.status === "delivered"
                                ? "border-success/30 bg-success/15 text-success"
                                : stop.status === "failed"
                                  ? "border-destructive/30 bg-destructive/10 text-destructive"
                                  : "border-border bg-muted/50 text-foreground",
                            )}
                          >
                            {stop.status === "delivered" ? (
                              <CheckCircle2 className="h-4 w-4" />
                            ) : (
                              stop.stop_sequence
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-foreground">{stop.contact_name}</p>
                              <StatusBadge
                                variant={stopBadgeVariant(stop.status)}
                                className="capitalize"
                              >
                                {stop.status.replaceAll("_", " ")}
                              </StatusBadge>
                            </div>
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                              <MapPin className="h-3.5 w-3.5 shrink-0" />
                              <span>{stop.address_snapshot}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pl-10 sm:pl-0">
                          {stop.contact_phone ? (
                            <a
                              href={`tel:${stop.contact_phone}`}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-input bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                            >
                              <Phone className="h-3.5 w-3.5 text-primary" />
                              Call
                            </a>
                          ) : null}
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-input bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-primary" />
                            Maps
                          </a>
                        </div>
                      </div>

                      {!isClosed ? (
                        <div className="space-y-2.5 border-t border-border/70 pt-3">
                          <div className="grid gap-2 sm:grid-cols-2">
                            <Input
                              placeholder="Recipient Name (POD)"
                              value={recipientByStop[stop.id] ?? ""}
                              onChange={(e) =>
                                setRecipientByStop((prev) => ({
                                  ...prev,
                                  [stop.id]: e.target.value,
                                }))
                              }
                            />
                            <Input
                              placeholder="POD / Issue Note (crates, remarks, failure reason)"
                              value={notesByStop[stop.id] ?? ""}
                              onChange={(e) =>
                                setNotesByStop((prev) => ({ ...prev, [stop.id]: e.target.value }))
                              }
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {stop.status === "pending" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  stopMut.mutate({ id: stop.id, status: "out_for_delivery" })
                                }
                                disabled={stopMut.isPending}
                              >
                                <Navigation className="h-3.5 w-3.5" />
                                Out for Delivery
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              onClick={() => stopMut.mutate({ id: stop.id, status: "delivered" })}
                              disabled={stopMut.isPending}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Mark Delivered
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => handleMarkFailed(stop.id)}
                              disabled={stopMut.isPending}
                            >
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Mark Failed
                            </Button>
                          </div>
                        </div>
                      ) : stop.recipient_name || stop.pod_notes ? (
                        <div className="rounded-lg border border-success/20 bg-success/5 px-3 py-2 text-xs text-muted-foreground">
                          {stop.recipient_name ? (
                            <span>
                              Received by{" "}
                              <strong className="text-foreground">{stop.recipient_name}</strong>
                            </span>
                          ) : null}
                          {stop.recipient_name && stop.pod_notes ? " · " : null}
                          {stop.pod_notes ? <span>{stop.pod_notes}</span> : null}
                        </div>
                      ) : null}

                      <DocumentsPanel
                        entityType="delivery_stop"
                        entityId={stop.id}
                        allowedDocTypes={["pod_photo"]}
                        defaultDocType="pod_photo"
                        canUpload={!isClosed}
                        canDelete={!isClosed}
                        variant="compact"
                      />
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          );
        })}

        {routes.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-primary">
                <Truck className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-bold text-foreground">No assigned routes</p>
              <p className="mt-1 text-xs text-muted-foreground">
                No delivery routes are assigned to you right now.
              </p>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function DriverPortalPage() {
  return (
    <RouteGuard requiredPermissions={["deliveries.update"]} loginPath="/login/driver">
      <DriverPortalContent />
    </RouteGuard>
  );
}
