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
import type { AuditLogItem } from "@/types/auth";

export default function AuditLogsPage() {
  const [page, setPage] = React.useState(1);

  const query = useQuery({
    queryKey: ["admin-audit-logs", page],
    queryFn: () => rolesService.listAuditLogs(page, 20),
  });

  const columns: DataTableColumn<AuditLogItem>[] = [
    {
      key: "action",
      header: "Action",
      render: (r) => <span className="font-mono text-xs">{r.action}</span>,
    },
    {
      key: "target",
      header: "Target",
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {r.target_entity_type} {r.target_entity_id ? `(${r.target_entity_id.slice(0, 8)})` : ""}
        </span>
      ),
    },
    {
      key: "result",
      header: "Result",
      render: (r) => (
        <StatusBadge variant={r.result === "success" ? "success" : "destructive"}>
          {r.result}
        </StatusBadge>
      ),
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
    <RouteGuard requiredPermissions={["audit_logs.read"]}>
      <AppShell>
        <PageHeader
          title="Audit Logs"
          description="Immutable administrative and security action history."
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
              emptyTitle="No audit logs recorded"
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
