"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";

import { AppShell } from "@/components/layouts/app-shell";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { formatBusinessDateTime } from "@/lib/utils";
import { rolesService } from "@/services/roles.service";
import type { SecurityEventItem } from "@/types/auth";

export default function SecurityEventsPage() {
  const [page, setPage] = React.useState(1);

  const query = useQuery({
    queryKey: ["admin-security-events", page],
    queryFn: () => rolesService.listSecurityEvents(page, 20),
  });

  const columns: DataTableColumn<SecurityEventItem>[] = [
    {
      key: "event",
      header: "Event Type",
      render: (r) => <span className="font-mono text-xs">{r.event_type}</span>,
    },
    {
      key: "severity",
      header: "Severity",
      render: (r) => (
        <StatusBadge
          variant={
            r.severity === "critical"
              ? "destructive"
              : r.severity === "warning"
                ? "warning"
                : "neutral"
          }
        >
          {r.severity}
        </StatusBadge>
      ),
    },
    {
      key: "ip",
      header: "IP Address",
      render: (r) => <span className="text-xs text-muted-foreground">{r.ip_address ?? "-"}</span>,
    },
    {
      key: "created",
      header: "Timestamp (IST)",
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {formatBusinessDateTime(r.created_at)}
        </span>
      ),
    },
  ];

  return (
    <RouteGuard requiredPermissions={["security_events.read"]}>
      <AppShell>
        <PageHeader
          title="Security Events"
          description="Monitor suspicious authentication activity, lockouts, and unauthorized access attempts."
        />
        {query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        ) : (
          <>
            <DataTable
              columns={columns}
              data={query.data?.data ?? []}
              rowKey={(r) => r.id}
              isLoading={query.isLoading}
              emptyTitle="No security events recorded"
            />
            {query.data ? (
              <Pagination
                page={query.data.meta.page}
                totalPages={query.data.meta.total_pages}
                onPageChange={setPage}
              />
            ) : null}
          </>
        )}
      </AppShell>
    </RouteGuard>
  );
}
