"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { formatBusinessDateTime } from "@/lib/utils";
import { usersService } from "@/services/users.service";
import type { InvitationItem } from "@/types/auth";

export default function InvitationsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = React.useState(1);

  const query = useQuery({
    queryKey: ["admin-invitations", page],
    queryFn: () => usersService.listInvitations({ page, page_size: 20 }),
  });

  const revokeMut = useMutation({
    mutationFn: usersService.revokeInvitation,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-invitations"] });
      notify({ title: "Invitation revoked", variant: "warning" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const columns: DataTableColumn<InvitationItem>[] = [
    {
      key: "name",
      header: "Recipient",
      render: (r) => (
        <div>
          <p className="font-medium">{r.full_name}</p>
          <p className="text-xs text-muted-foreground">{r.email ?? r.mobile_number}</p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (r) => (
        <span className="text-xs capitalize text-muted-foreground">
          {r.account_category.replace(/_/g, " ")}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <StatusBadge
          variant={
            r.status === "accepted"
              ? "success"
              : r.status === "pending"
                ? "warning"
                : "destructive"
          }
        >
          {r.status}
        </StatusBadge>
      ),
    },
    {
      key: "expires",
      header: "Expires",
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {formatBusinessDateTime(r.expires_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) =>
        r.status === "pending" ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={() => revokeMut.mutate(r.id)}
          >
            <Ban className="h-3.5 w-3.5" />
            Revoke
          </Button>
        ) : null,
    },
  ];

  return (
    <RouteGuard requiredPermissions={["users.create"]}>
      <AppShell>
        <PageHeader
          title="User Invitations"
          description="Track pending, accepted, expired, and revoked onboarding invitations."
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
              emptyTitle="No invitations found"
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
