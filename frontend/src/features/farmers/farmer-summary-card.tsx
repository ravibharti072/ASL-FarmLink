"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Sprout } from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { farmersService } from "@/services/farmers.service";

export function FarmerSummaryCard() {
  const { isAuthenticated, hasPermission } = useAuth();
  const canReadFarmers = isAuthenticated && hasPermission("farmers.read");

  const summaryQuery = useQuery({
    queryKey: ["farmers-summary"],
    queryFn: farmersService.getSummary,
    enabled: canReadFarmers,
    staleTime: 30_000,
  });

  if (!canReadFarmers) {
    return null;
  }

  return (
    <DashboardCard
      title="Registered Farmers"
      description="Live supplier network metrics from centralized PostgreSQL"
      icon={<Sprout className="h-4 w-4" />}
      action={
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/farmers">
            Manage Farmers
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      }
    >
      {summaryQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : summaryQuery.data ? (
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-md border bg-background p-3">
            <p className="text-xs text-muted-foreground">Total Farmers</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">
              {summaryQuery.data.total_farmers}
            </p>
          </div>
          <div className="rounded-md border bg-background p-3">
            <p className="text-xs text-muted-foreground">Active Farmers</p>
            <div className="mt-1 flex items-center gap-2">
              <p className="text-2xl font-semibold text-foreground">
                {summaryQuery.data.active_farmers}
              </p>
              <StatusBadge variant="success">Active</StatusBadge>
            </div>
          </div>
          <div className="rounded-md border bg-background p-3">
            <p className="text-xs text-muted-foreground">Inactive Farmers</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">
              {summaryQuery.data.inactive_farmers}
            </p>
          </div>
          <div className="rounded-md border bg-background p-3">
            <p className="text-xs text-muted-foreground">Produce Listings</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">
              {summaryQuery.data.total_availability_listings}
            </p>
          </div>
        </div>
      ) : null}
    </DashboardCard>
  );
}
