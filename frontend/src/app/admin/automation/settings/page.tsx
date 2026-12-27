"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Building2,
  CheckCircle2,
  Loader2,
  PauseCircle,
  Sprout,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/error-state";
import { KpiCard } from "@/components/shared/kpi-card";
import { RouteGuard } from "@/components/shared/route-guard";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { cn, formatBusinessDateTime } from "@/lib/utils";
import { whatsappService } from "@/services/whatsapp.service";
import type { AutomationTriggerItem } from "@/types/whatsapp";

type AudienceFilter = "all" | "farmer" | "customer";

function isFarmerTrigger(trigger: AutomationTriggerItem): boolean {
  const key = trigger.trigger_key.toLowerCase();
  const template = (trigger.template_name ?? "").toLowerCase();
  return key.startsWith("po_") || key.includes("farmer") || template.includes("farmer");
}

export default function AutomationSettingsPage() {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const canManage = hasPermission("automation.manage");
  const queryClient = useQueryClient();

  const [updatingKey, setUpdatingKey] = React.useState<string | null>(null);
  const [audience, setAudience] = React.useState<AudienceFilter>("all");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "enabled" | "disabled">("all");
  const [search, setSearch] = React.useState("");

  const triggersQuery = useQuery({
    queryKey: ["whatsapp-automation-triggers"],
    queryFn: () => whatsappService.listTriggers(),
  });

  const toggleMutation = useMutation({
    mutationFn: (vars: { triggerKey: string; isEnabled: boolean; name: string }) => {
      setUpdatingKey(vars.triggerKey);
      return whatsappService.updateTrigger(vars.triggerKey, { is_enabled: vars.isEnabled });
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-automation-triggers"] });
      notify({
        variant: "success",
        title: `${vars.name} ${vars.isEnabled ? "enabled" : "disabled"}`,
      });
    },
    onError: (err: Error) => {
      notify({
        variant: "destructive",
        title: "Failed to update trigger",
        description: err.message,
      });
    },
    onSettled: () => setUpdatingKey(null),
  });

  const triggers = React.useMemo(() => triggersQuery.data ?? [], [triggersQuery.data]);
  const enabledCount = triggers.filter((t) => t.is_enabled).length;
  const pausedCount = triggers.length - enabledCount;
  const farmerTriggers = triggers.filter(isFarmerTrigger);
  const customerTriggers = triggers.filter((t) => !isFarmerTrigger(t));

  const filteredTriggers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return triggers.filter((t) => {
      const farmer = isFarmerTrigger(t);
      if (audience === "farmer" && !farmer) return false;
      if (audience === "customer" && farmer) return false;
      if (statusFilter === "enabled" && !t.is_enabled) return false;
      if (statusFilter === "disabled" && t.is_enabled) return false;
      if (q) {
        const hay = `${t.name} ${t.description} ${t.template_name ?? ""} ${t.trigger_key}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [triggers, audience, statusFilter, search]);

  const columns: DataTableColumn<AutomationTriggerItem>[] = [
    {
      key: "trigger",
      header: "Trigger",
      className: "w-[36%]",
      render: (t) => (
        <div className="min-w-0">
          <p className="font-medium text-foreground">{t.name}</p>
          <p className="text-xs text-muted-foreground">{t.description}</p>
        </div>
      ),
    },
    {
      key: "audience",
      header: "Audience",
      className: "w-[13%] whitespace-nowrap",
      render: (t) =>
        isFarmerTrigger(t) ? (
          <StatusBadge variant="default">
            <Sprout className="h-3 w-3" />
            Farmer
          </StatusBadge>
        ) : (
          <StatusBadge variant="neutral">
            <Building2 className="h-3 w-3" />
            Customer
          </StatusBadge>
        ),
    },
    {
      key: "template",
      header: "Template",
      className: "w-[21%] whitespace-nowrap",
      render: (t) => (
        <span
          className="block truncate font-mono text-xs text-muted-foreground"
          title={t.template_name}
        >
          {t.template_name || "—"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-[11%] whitespace-nowrap",
      render: (t) => (
        <StatusBadge variant={t.is_enabled ? "success" : "neutral"}>
          {t.is_enabled ? "Enabled" : "Disabled"}
        </StatusBadge>
      ),
    },
    {
      key: "updated",
      header: "Updated",
      className: "w-[10%] whitespace-nowrap",
      render: (t) => (
        <span className="text-xs tabular-nums text-muted-foreground">
          {t.updated_at ? formatBusinessDateTime(t.updated_at) : "Default"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Action",
      className: "w-[9%] whitespace-nowrap text-right",
      render: (t) => {
        if (!canManage) {
          return <span className="text-xs text-muted-foreground">Read only</span>;
        }
        const isUpdating = updatingKey === t.trigger_key;
        return (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant={t.is_enabled ? "outline" : "default"}
              className="h-8 min-w-[84px] rounded-lg px-3 text-xs"
              onClick={() =>
                toggleMutation.mutate({
                  triggerKey: t.trigger_key,
                  isEnabled: !t.is_enabled,
                  name: t.name,
                })
              }
              disabled={isUpdating || toggleMutation.isPending}
            >
              {isUpdating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : t.is_enabled ? (
                "Disable"
              ) : (
                "Enable"
              )}
            </Button>
          </div>
        );
      },
    },
  ];

  const audienceTabs: { key: AudienceFilter; label: string; count: number }[] = [
    { key: "all", label: "All", count: triggers.length },
    { key: "farmer", label: "Farmer", count: farmerTriggers.length },
    { key: "customer", label: "Customer", count: customerTriggers.length },
  ];

  return (
    <RouteGuard requiredPermissions={["automation.read"]}>
      <AppShell>
        {/* Flat title row matching Users / Settings / Farmers / Customers */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
            Automation Settings
          </h1>
        </div>

        {/* 4-column KPI strip with signature teal hero card */}
        {triggersQuery.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Triggers"
              value={triggers.length}
              icon={Bell}
              variant="hero"
            />
            <KpiCard
              label="Enabled"
              value={enabledCount}
              icon={CheckCircle2}
              theme="green"
            />
            <KpiCard
              label="Disabled"
              value={pausedCount}
              icon={PauseCircle}
              theme="amber"
            />
            <KpiCard
              label="Farmer Triggers"
              value={farmerTriggers.length}
              icon={Sprout}
              theme="teal"
            />
          </div>
        )}

        {/* Unified triggers card */}
        {triggersQuery.isError ? (
          <ErrorState
            title="Unable to load automation settings"
            message="Please check your connection and try again."
            onRetry={() => void triggersQuery.refetch()}
          />
        ) : (
          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Bell className="h-5 w-5 shrink-0 text-primary" />
                <h2 className="text-lg font-bold leading-tight text-foreground">
                  WhatsApp Triggers
                </h2>
              </div>

              <div className="inline-flex items-center gap-1 rounded-xl bg-muted p-1">
                {audienceTabs.map((tab) => {
                  const active = audience === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setAudience(tab.key)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                        active
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span>{tab.label}</span>
                      <span className="tabular-nums opacity-85">{tab.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 border-b border-border px-5 py-3 sm:grid-cols-[1fr_180px]">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search trigger name, description or template"
                className="w-full"
              />

              <Select
                value={statusFilter}
                onValueChange={(val) =>
                  setStatusFilter(val as "all" | "enabled" | "disabled")
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="enabled">Enabled</SelectItem>
                  <SelectItem value="disabled">Disabled</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <DataTable
              columns={columns}
              data={filteredTriggers}
              rowKey={(t) => t.trigger_key}
              isLoading={triggersQuery.isLoading}
              emptyTitle="No matching triggers"
              emptyDescription="Adjust your search or filters to view WhatsApp triggers."
              className="rounded-none border-0 shadow-none"
            />

            {!triggersQuery.isLoading && triggers.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-4 py-3 text-[12.5px] text-muted-foreground">
                <span className="tabular-nums">
                  Showing{" "}
                  <strong className="font-semibold text-foreground">
                    {filteredTriggers.length}
                  </strong>{" "}
                  of{" "}
                  <strong className="font-semibold text-foreground">
                    {triggers.length}
                  </strong>{" "}
                  triggers
                </span>
                <span className="tabular-nums">
                  <strong className="font-semibold text-foreground">{enabledCount}</strong>{" "}
                  enabled ·{" "}
                  <strong className="font-semibold text-foreground">{pausedCount}</strong>{" "}
                  disabled
                </span>
              </div>
            ) : null}
          </Card>
        )}
      </AppShell>
    </RouteGuard>
  );
}
