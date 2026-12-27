"use client";

import * as React from "react";
import { Activity, Database, RefreshCw, Server } from "lucide-react";

import { DashboardCard } from "@/components/shared/dashboard-card";
import { ErrorState } from "@/components/shared/error-state";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiBaseUrl } from "@/config/env";
import {
  useSystemLiveness,
  useSystemReadiness,
} from "@/hooks/use-system-health";
import { formatBusinessDateTime } from "@/lib/utils";

export function SystemStatusPanel() {
  const liveness = useSystemLiveness();
  const readiness = useSystemReadiness();

  const handleRefresh = () => {
    void liveness.refetch();
    void readiness.refetch();
  };

  const isLoading = liveness.isLoading || readiness.isLoading;
  const isFetching = liveness.isFetching || readiness.isFetching;

  return (
    <DashboardCard
      title="Backend & Infrastructure Connectivity"
      description={`Live status from ${getApiBaseUrl()}`}
      icon={<Activity className="h-4 w-4" />}
      action={
        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      }
    >
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : liveness.isError ? (
        <ErrorState
          title="Backend Unreachable"
          message={liveness.error.message}
          onRetry={handleRefresh}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            {/* FastAPI Liveness */}
            <div className="rounded-lg border bg-background p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Server className="h-3.5 w-3.5" />
                  FastAPI Backend
                </span>
                <StatusBadge variant="success">Connected</StatusBadge>
              </div>
              <p className="mt-2 text-sm font-semibold text-foreground">
                {liveness.data?.service} v{liveness.data?.version}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Env: {liveness.data?.environment} · TZ:{" "}
                {liveness.data?.business_timezone}
              </p>
            </div>

            {/* PostgreSQL Readiness */}
            <div className="rounded-lg border bg-background p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Database className="h-3.5 w-3.5" />
                  PostgreSQL
                </span>
                {readiness.data?.dependencies.postgres?.status === "up" ? (
                  <StatusBadge variant="success">Up</StatusBadge>
                ) : (
                  <StatusBadge variant="destructive">Down</StatusBadge>
                )}
              </div>
              <p className="mt-2 text-sm font-semibold text-foreground">
                {readiness.data?.dependencies.postgres?.status === "up"
                  ? "Healthy"
                  : readiness.isError
                    ? "Unavailable (503)"
                    : "Disconnected"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {readiness.data?.dependencies.postgres?.latency_ms != null
                  ? `Latency: ${readiness.data.dependencies.postgres.latency_ms} ms`
                  : readiness.data?.dependencies.postgres?.detail ??
                    "Check /api/v1/ready"}
              </p>
            </div>

            {/* Redis Readiness */}
            <div className="rounded-lg border bg-background p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Activity className="h-3.5 w-3.5" />
                  Redis & Celery Broker
                </span>
                {readiness.data?.dependencies.redis?.status === "up" ? (
                  <StatusBadge variant="success">Up</StatusBadge>
                ) : (
                  <StatusBadge variant="destructive">Down</StatusBadge>
                )}
              </div>
              <p className="mt-2 text-sm font-semibold text-foreground">
                {readiness.data?.dependencies.redis?.status === "up"
                  ? "Healthy"
                  : readiness.isError
                    ? "Unavailable (503)"
                    : "Disconnected"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {readiness.data?.dependencies.redis?.latency_ms != null
                  ? `Latency: ${readiness.data.dependencies.redis.latency_ms} ms`
                  : readiness.data?.dependencies.redis?.detail ??
                    "Check /api/v1/ready"}
              </p>
            </div>
          </div>

          {liveness.data?.timestamp_utc ? (
            <p className="text-xs text-muted-foreground">
              Last verified (IST):{" "}
              <span className="font-medium text-foreground">
                {formatBusinessDateTime(liveness.data.timestamp_utc)}
              </span>
            </p>
          ) : null}
        </div>
      )}
    </DashboardCard>
  );
}
