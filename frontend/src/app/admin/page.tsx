"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Banknote,
  Building2,
  IndianRupee,
  Package,
  Plus,
  Settings,
  ShoppingCart,
  Sprout,
  TrendingUp,
  Truck,
  Users,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { ErrorState } from "@/components/shared/error-state";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatBusinessDateTime } from "@/lib/utils";
import { systemService } from "@/services/system.service";

interface KpiItem {
  key: string;
  label: string;
  value: string | number;
  icon: typeof Sprout;
  href?: string;
  helperText?: string;
  accentClass: string;
}

export default function AdminDashboardPage() {
  const { hasPermission } = useAuth();

  const summaryQuery = useQuery({
    queryKey: ["dashboard-summary"],
    queryFn: systemService.getDashboardSummary,
    staleTime: 30_000,
  });

  const kpis = summaryQuery.data?.kpis;

  // Only render KPI cards backed by implemented modules (no fake data)
  const visibleKpis = React.useMemo(() => {
    if (!kpis) return [];
    const cards: KpiItem[] = [];

    if (kpis.today_sales_inr !== null) {
      cards.push({
        key: "today_sales",
        label: "Today's Sales",
        value: `₹${kpis.today_sales_inr}`,
        icon: IndianRupee,
        helperText:
          kpis.today_orders !== null ? `${kpis.today_orders} order(s) today` : undefined,
        accentClass: "bg-primary/10 text-primary",
      });
    }
    if (kpis.outstanding_customer_payments_inr !== null) {
      cards.push({
        key: "outstanding_customer_payments",
        label: "Outstanding Receivables",
        value: `₹${kpis.outstanding_customer_payments_inr}`,
        icon: Banknote,
        helperText: "Customer payments due",
        accentClass: "bg-secondary/10 text-secondary",
      });
    }
    if (kpis.contribution_margin_inr !== null) {
      cards.push({
        key: "contribution_margin",
        label: "Contribution Margin",
        value: `₹${kpis.contribution_margin_inr}`,
        icon: TrendingUp,
        helperText: "Net margin",
        accentClass: "bg-success/10 text-success",
      });
    }
    if (kpis.procurement_cost_inr !== null) {
      cards.push({
        key: "procurement_cost",
        label: "Procurement Cost",
        value: `₹${kpis.procurement_cost_inr}`,
        icon: Package,
        helperText: "Farm-gate sourcing",
        accentClass: "bg-warning/15 text-warning",
      });
    }
    if (kpis.today_orders !== null) {
      cards.push({
        key: "today_orders",
        label: "Orders Today",
        value: kpis.today_orders,
        icon: ShoppingCart,
        href: "/admin/orders",
        accentClass: "bg-primary/10 text-primary",
      });
    }
    if (kpis.active_farmers !== null) {
      cards.push({
        key: "active_farmers",
        label: "Active Farmers",
        value: kpis.active_farmers,
        icon: Sprout,
        href: "/admin/farmers",
        helperText:
          summaryQuery.data?.produce_availability_listings != null
            ? `${summaryQuery.data.produce_availability_listings} listing(s)`
            : undefined,
        accentClass: "bg-success/10 text-success",
      });
    }
    if (kpis.active_customers !== null) {
      cards.push({
        key: "active_customers",
        label: "Active Customers",
        value: kpis.active_customers,
        icon: Building2,
        href: "/admin/customers",
        accentClass: "bg-secondary/10 text-secondary",
      });
    }
    if (kpis.pending_deliveries !== null) {
      cards.push({
        key: "pending_deliveries",
        label: "Pending Deliveries",
        value: kpis.pending_deliveries,
        icon: Truck,
        accentClass: "bg-warning/15 text-warning",
      });
    }
    if (kpis.pending_farmer_payments_inr !== null) {
      cards.push({
        key: "pending_farmer_payments",
        label: "Pending Farmer Payouts",
        value: `₹${kpis.pending_farmer_payments_inr}`,
        icon: Banknote,
        accentClass: "bg-destructive/10 text-destructive",
      });
    }

    return cards;
  }, [kpis, summaryQuery.data?.produce_availability_listings]);

  const primaryKpis = visibleKpis.slice(0, 4);
  const secondaryKpis = visibleKpis.slice(4);

  const shortcuts = [
    {
      label: "Add Farmer",
      href: "/admin/farmers/new",
      icon: Plus,
      visible: hasPermission("farmers.create"),
    },
    {
      label: "Add Customer",
      href: "/admin/customers/new",
      icon: Plus,
      visible: hasPermission("customers.create"),
    },
    {
      label: "Orders",
      href: "/admin/orders",
      icon: ShoppingCart,
      visible: true,
    },
    {
      label: "Procurement",
      href: "/admin/procurement",
      icon: Package,
      visible: true,
    },
    {
      label: "Users",
      href: "/admin/users",
      icon: Users,
      visible: hasPermission("users.create"),
    },
    {
      label: "Settings",
      href: "/admin/settings",
      icon: Settings,
      visible: true,
    },
  ].filter((s) => s.visible);

  return (
    <RouteGuard allowedCategories={["platform_admin", "internal_staff"]}>
      <AppShell>
        <div className="space-y-5">
          {/* Header (ASL-Eats crisp title + live view switcher) */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-foreground">
                FarmLink Overview
              </h1>
              <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                Super Admin • {formatBusinessDateTime(new Date().toISOString())}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-xl border bg-card p-1 text-xs shadow-sm">
              <span className="rounded-lg bg-primary px-3.5 py-1.5 font-bold text-primary-foreground shadow-sm">
                Live
              </span>
              <Link
                href="/admin/reports"
                className="rounded-lg px-3.5 py-1.5 font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                Reports
              </Link>
              <Link
                href="/admin/operations"
                className="rounded-lg px-3.5 py-1.5 font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                Operations
              </Link>
            </div>
          </div>

          {summaryQuery.isLoading ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Skeleton className="h-32 w-full rounded-2xl" />
                <Skeleton className="h-32 w-full rounded-2xl" />
                <Skeleton className="h-32 w-full rounded-2xl" />
                <Skeleton className="h-32 w-full rounded-2xl" />
              </div>
              <Skeleton className="h-20 w-full rounded-2xl" />
            </div>
          ) : summaryQuery.isError ? (
            <ErrorState
              message={summaryQuery.error.message}
              onRetry={() => void summaryQuery.refetch()}
            />
          ) : (
            <>
              {/* Primary 4-Column KPI Row (1st card is Hero Dark Teal) */}
              {primaryKpis.length > 0 ? (
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-[1.25fr_repeat(3,minmax(0,1fr))]">
                  {primaryKpis.map((card, index) => {
                    const Icon = card.icon;
                    const isHero = index === 0;
                    return (
                      <Card
                        key={card.key}
                        className={cn(
                          "rounded-2xl border transition-all duration-150 hover:-translate-y-px",
                          isHero
                            ? "aerostate-hero-card border-transparent"
                            : "bg-card text-card-foreground shadow-sm hover:border-border/80 hover:shadow-md",
                        )}
                      >
                        <CardContent className="flex h-full flex-col justify-between p-5">
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={cn(
                                "text-[11px] font-semibold uppercase tracking-wider",
                                isHero
                                  ? "text-primary-foreground/80"
                                  : "text-muted-foreground",
                              )}
                            >
                              {card.label}
                            </span>
                            <div
                              className={cn(
                                "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                                isHero ? "bg-white/15 text-white" : card.accentClass,
                              )}
                            >
                              <Icon className="h-4 w-4" />
                            </div>
                          </div>

                          <div className="mt-3">
                            <p className="truncate text-2xl font-extrabold tracking-tight">
                              {card.value}
                            </p>
                            {card.helperText ? (
                              <p
                                className={cn(
                                  "mt-1 truncate text-xs",
                                  isHero
                                    ? "text-primary-foreground/75"
                                    : "text-muted-foreground",
                                )}
                              >
                                {card.helperText}
                              </p>
                            ) : null}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              ) : null}

              {/* Secondary Mini-Stats Strip (ASL-Eats unified strip) */}
              {secondaryKpis.length > 0 ? (
                <div className="grid grid-cols-2 gap-3 rounded-2xl border bg-card px-4 py-3 shadow-sm sm:grid-cols-3 lg:grid-cols-5">
                  {secondaryKpis.map((card) => {
                    const Icon = card.icon;
                    const content = (
                      <div className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-muted/50">
                        <div
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                            card.accentClass,
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {card.label}
                          </p>
                          <p className="truncate text-base font-bold text-foreground">
                            {card.value}
                          </p>
                        </div>
                      </div>
                    );
                    return card.href ? (
                      <Link key={card.key} href={card.href}>
                        {content}
                      </Link>
                    ) : (
                      <React.Fragment key={card.key}>{content}</React.Fragment>
                    );
                  })}
                </div>
              ) : null}

              {/* Live Operations Snapshot + Quick Shortcuts */}
              <div className="grid gap-4 lg:grid-cols-12">
                <Card className="rounded-2xl border bg-card shadow-sm lg:col-span-7">
                  <CardContent className="p-5">
                    <div className="mb-4 flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-foreground">
                        Live Operations Snapshot
                      </h2>
                      <span className="text-xs text-muted-foreground">
                        Real-time supply chain
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border bg-muted/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Attention
                        </p>
                        <p className="mt-1 text-lg font-bold text-foreground">
                          {summaryQuery.data?.attention_items.length ?? 0}
                        </p>
                        <p className="text-[11px] text-muted-foreground">Open alerts</p>
                      </div>
                      <div className="rounded-xl border bg-muted/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Listings
                        </p>
                        <p className="mt-1 text-lg font-bold text-foreground">
                          {summaryQuery.data?.produce_availability_listings ?? 0}
                        </p>
                        <p className="text-[11px] text-muted-foreground">Produce live</p>
                      </div>
                      <div className="rounded-xl border bg-muted/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Deliveries
                        </p>
                        <p className="mt-1 text-lg font-bold text-foreground">
                          {kpis?.pending_deliveries ?? 0}
                        </p>
                        <p className="text-[11px] text-muted-foreground">In transit</p>
                      </div>
                      <div className="rounded-xl border bg-muted/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Orders
                        </p>
                        <p className="mt-1 text-lg font-bold text-foreground">
                          {kpis?.today_orders ?? 0}
                        </p>
                        <p className="text-[11px] text-muted-foreground">Today</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="rounded-2xl border bg-card shadow-sm lg:col-span-5">
                  <CardContent className="p-5">
                    <h2 className="mb-4 text-sm font-semibold text-foreground">
                      Quick Shortcuts
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      {shortcuts.map((shortcut) => {
                        const Icon = shortcut.icon;
                        return (
                          <Link
                            key={shortcut.href}
                            href={shortcut.href}
                            className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-accent"
                          >
                            <Icon className="h-3.5 w-3.5 text-primary" />
                            {shortcut.label}
                          </Link>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Bottom 2-Column Row: Attention Items & Recent Activity */}
              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="rounded-2xl border bg-card shadow-sm">
                  <CardContent className="p-5">
                    <div className="mb-3 flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-warning" />
                      <div>
                        <h2 className="text-sm font-semibold text-foreground">
                          Items Requiring Attention
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Actionable items across active modules
                        </p>
                      </div>
                    </div>
                    {summaryQuery.data && summaryQuery.data.attention_items.length > 0 ? (
                      <div className="space-y-2">
                        {summaryQuery.data.attention_items.map((item) => (
                          <Link
                            key={item.key}
                            href={item.href}
                            className="flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs transition-colors hover:bg-muted/40"
                          >
                            <span className="font-medium text-foreground">{item.title}</span>
                            <StatusBadge
                              variant={item.severity === "warning" ? "warning" : "neutral"}
                            >
                              {item.count}
                            </StatusBadge>
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <p className="py-8 text-center text-xs text-muted-foreground">
                        No pending attention items right now.
                      </p>
                    )}
                  </CardContent>
                </Card>

                <Card className="rounded-2xl border bg-card shadow-sm">
                  <CardContent className="p-5">
                    <div className="mb-3 flex items-center gap-2">
                      <Activity className="h-4 w-4 text-primary" />
                      <div>
                        <h2 className="text-sm font-semibold text-foreground">
                          Recent Activity
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Latest audited platform actions
                        </p>
                      </div>
                    </div>
                    {summaryQuery.data && summaryQuery.data.recent_activity.length > 0 ? (
                      <div className="space-y-2">
                        {summaryQuery.data.recent_activity.map((act) => (
                          <div
                            key={act.id}
                            className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-mono font-medium text-foreground">
                                {act.action}
                              </span>
                              <span className="ml-2 text-muted-foreground">
                                ({act.target_entity_type})
                              </span>
                            </div>
                            <span className="shrink-0 text-muted-foreground">
                              {formatBusinessDateTime(act.created_at)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="py-8 text-center text-xs text-muted-foreground">
                        No recent activity recorded yet.
                      </p>
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      </AppShell>
    </RouteGuard>
  );
}
