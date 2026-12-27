"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  History,
  KeyRound,
  LogOut,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination, paginateRows } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { cn, formatBusinessDateTime } from "@/lib/utils";
import { rolesService } from "@/services/roles.service";
import { usersService } from "@/services/users.service";
import type { UserDetail } from "@/types/auth";

type LoginAttemptRow = UserDetail["recent_login_attempts"][number];

function statusVariant(status: string): "success" | "warning" | "destructive" | "neutral" {
  switch (status) {
    case "active":
      return "success";
    case "suspended":
    case "deactivated":
      return "destructive";
    case "invited":
    case "pending_approval":
    case "pending_verification":
      return "warning";
    default:
      return "neutral";
  }
}

export default function UserDetailPage() {
  const params = useParams<{ id: string }>();
  const userId = params.id;
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [confirmAction, setConfirmAction] = React.useState<
    "suspend" | "deactivate" | "revoke_sessions" | null
  >(null);
  const [reason, setReason] = React.useState("Administrative security action");
  const [selectedRoles, setSelectedRoles] = React.useState<string[]>([]);
  const [historyPage, setHistoryPage] = React.useState(1);
  const [historyPageSize, setHistoryPageSize] = React.useState(10);

  const detailQuery = useQuery({
    queryKey: ["admin-user-detail", userId],
    queryFn: () => usersService.getDetail(userId),
  });

  const rolesQuery = useQuery({
    queryKey: ["admin-roles"],
    queryFn: rolesService.listRoles,
  });

  React.useEffect(() => {
    if (detailQuery.data) {
      setSelectedRoles(detailQuery.data.roles.map((r) => r.id));
    }
  }, [detailQuery.data]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-user-detail", userId] });
    void queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-users-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-users-limits"] });
  };

  const activateMut = useMutation({
    mutationFn: () => usersService.activate(userId),
    onSuccess: () => {
      refresh();
      notify({ title: "Account activated", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const suspendMut = useMutation({
    mutationFn: () => usersService.suspend(userId, reason),
    onSuccess: () => {
      setConfirmAction(null);
      refresh();
      notify({ title: "Account suspended", variant: "warning" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const deactivateMut = useMutation({
    mutationFn: () => usersService.deactivate(userId, reason),
    onSuccess: () => {
      setConfirmAction(null);
      refresh();
      notify({ title: "Account deactivated", variant: "destructive" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const revokeMut = useMutation({
    mutationFn: () => usersService.revokeSessions(userId),
    onSuccess: (res) => {
      setConfirmAction(null);
      refresh();
      notify({
        title: "Sessions revoked",
        description: `${res.revoked_count} active session(s) terminated.`,
        variant: "success",
      });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const assignRolesMut = useMutation({
    mutationFn: () => usersService.assignRoles(userId, selectedRoles),
    onSuccess: () => {
      refresh();
      notify({ title: "Roles updated", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Failed to assign roles", description: err.message, variant: "destructive" }),
  });

  const user = detailQuery.data;

  const loginColumns: DataTableColumn<LoginAttemptRow>[] = [
    {
      key: "method",
      header: "Method",
      className: "w-[18%] whitespace-nowrap",
      render: (a) => (
        <span className="font-semibold uppercase text-foreground">{a.auth_method}</span>
      ),
    },
    {
      key: "ip",
      header: "IP Address",
      className: "w-[22%] whitespace-nowrap",
      render: (a) => (
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {a.ip_address ?? "Unknown IP"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-[25%] whitespace-nowrap",
      render: (a) => (
        <StatusBadge variant={a.success ? "success" : "destructive"}>
          {a.success ? "Success" : a.failure_reason ?? "Failed"}
        </StatusBadge>
      ),
    },
    {
      key: "created_at",
      header: "Timestamp",
      className: "w-[35%] whitespace-nowrap text-right",
      render: (a) => (
        <span className="tabular-nums text-muted-foreground">
          {formatBusinessDateTime(a.created_at)}
        </span>
      ),
    },
  ];

  const historyPagination = React.useMemo(
    () => paginateRows(user?.recent_login_attempts ?? [], historyPage, historyPageSize),
    [user?.recent_login_attempts, historyPage, historyPageSize],
  );

  const rolesChanged = React.useMemo(() => {
    if (!user) return false;
    const currentIds = new Set(user.roles.map((r) => r.id));
    if (currentIds.size !== selectedRoles.length) return true;
    return selectedRoles.some((id) => !currentIds.has(id));
  }, [user, selectedRoles]);

  return (
    <RouteGuard requiredPermissions={["users.read"]}>
      <AppShell>
        <PageHeader
          kicker="Administration"
          icon={UserCheck}
          title={user?.full_name ?? "User Details"}
          description={user ? `${user.email ?? user.mobile_number ?? user.id}` : "Loading..."}
          badge={
            user ? (
              <StatusBadge variant={statusVariant(user.status)} className="capitalize">
                {user.status.replace(/_/g, " ")}
              </StatusBadge>
            ) : null
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline">
                <Link href="/admin/users">
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Link>
              </Button>
              {user && hasPermission("users.sessions.revoke") ? (
                <Button variant="outline" onClick={() => setConfirmAction("revoke_sessions")}>
                  <LogOut className="h-4 w-4" />
                  Revoke Sessions
                </Button>
              ) : null}
              {user && hasPermission("users.update") && user.status !== "active" ? (
                <Button
                  disabled={activateMut.isPending}
                  onClick={() => activateMut.mutate()}
                >
                  Activate Account
                </Button>
              ) : null}
              {user && hasPermission("users.deactivate") && user.status === "active" ? (
                <>
                  <Button variant="outline" onClick={() => setConfirmAction("suspend")}>
                    Suspend
                  </Button>
                  <Button variant="destructive" onClick={() => setConfirmAction("deactivate")}>
                    Deactivate
                  </Button>
                </>
              ) : null}
            </div>
          }
        />

        {detailQuery.isLoading ? (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <Skeleton className="h-56 w-full rounded-2xl" />
              <Skeleton className="h-56 w-full rounded-2xl" />
            </div>
            <Skeleton className="h-40 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        ) : detailQuery.isError ? (
          <ErrorState
            message={detailQuery.error.message}
            onRetry={() => void detailQuery.refetch()}
          />
        ) : user ? (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Identity & Security Summary */}
              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <CardHeader className="border-b border-border px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <UserCheck className="h-4 w-4" />
                    </span>
                    <div>
                      <CardTitle className="text-[15px] font-bold text-foreground">
                        Identity &amp; Security
                      </CardTitle>
                      <CardDescription className="mt-0.5 text-xs">
                        Account category, authentication status, and profile details.
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-5">
                  <dl className="grid grid-cols-2 gap-4 text-[13px]">
                    <div className="space-y-0.5">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Category
                      </dt>
                      <dd className="font-medium capitalize text-foreground">
                        {user.account_category.replace(/_/g, " ")}
                      </dd>
                    </div>
                    <div className="space-y-0.5">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        MFA Status
                      </dt>
                      <dd className="font-medium text-foreground">
                        {user.mfa_enabled ? (
                          <StatusBadge variant="success">Enabled</StatusBadge>
                        ) : (
                          <StatusBadge variant="neutral">Not Enabled</StatusBadge>
                        )}
                      </dd>
                    </div>
                    <div className="space-y-0.5">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Email
                      </dt>
                      <dd className="truncate font-medium text-foreground" title={user.email ?? "-"}>
                        {user.email ?? "-"}
                      </dd>
                    </div>
                    <div className="space-y-0.5">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Mobile
                      </dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {user.mobile_number ?? "-"}
                      </dd>
                    </div>
                    <div className="space-y-0.5">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Active Sessions
                      </dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {user.active_sessions_count}
                      </dd>
                    </div>
                    <div className="space-y-0.5">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Last Login
                      </dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {user.last_login_at ? formatBusinessDateTime(user.last_login_at) : "Never"}
                      </dd>
                    </div>
                    <div className="space-y-0.5">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Department
                      </dt>
                      <dd className="font-medium text-foreground">{user.department ?? "-"}</dd>
                    </div>
                    <div className="space-y-0.5">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Designation
                      </dt>
                      <dd className="font-medium text-foreground">{user.designation ?? "-"}</dd>
                    </div>
                    {user.organization_name ? (
                      <div className="space-y-0.5 sm:col-span-2">
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Organization
                        </dt>
                        <dd className="font-medium text-foreground">{user.organization_name}</dd>
                      </div>
                    ) : null}
                    {user.deactivation_reason ? (
                      <div className="space-y-0.5 sm:col-span-2">
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Status Reason
                        </dt>
                        <dd className="font-medium text-destructive">{user.deactivation_reason}</dd>
                      </div>
                    ) : null}
                  </dl>
                </CardContent>
              </Card>

              {/* Assigned Roles */}
              <Card className="flex flex-col overflow-hidden rounded-2xl shadow-sm">
                <CardHeader className="border-b border-border px-5 py-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <KeyRound className="h-4 w-4" />
                      </span>
                      <div>
                        <CardTitle className="text-[15px] font-bold text-foreground">
                          Assigned Roles
                        </CardTitle>
                        <CardDescription className="mt-0.5 text-xs">
                          Select which roles govern this user&apos;s access.
                        </CardDescription>
                      </div>
                    </div>
                    <StatusBadge variant="neutral" className="tabular-nums">
                      {selectedRoles.length} selected
                    </StatusBadge>
                  </div>
                </CardHeader>
                <CardContent className="flex-1 p-5">
                  <div className="grid gap-2 sm:grid-cols-2">
                    {(rolesQuery.data ?? []).map((r) => {
                      const checked = selectedRoles.includes(r.id);
                      const disabled = !hasPermission("roles.assign");
                      return (
                        <label
                          key={r.id}
                          className={cn(
                            "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition-colors",
                            checked
                              ? "border-primary bg-primary/5 text-foreground"
                              : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-muted/30",
                            disabled && "cursor-not-allowed opacity-70",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            className="h-3.5 w-3.5 accent-primary"
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedRoles((prev) => [...prev, r.id]);
                              } else {
                                setSelectedRoles((prev) => prev.filter((id) => id !== r.id));
                              }
                            }}
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{r.name}</p>
                            <p className="truncate text-[10.5px] capitalize text-muted-foreground">
                              {r.category.replace(/_/g, " ")}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </CardContent>
                {hasPermission("roles.assign") ? (
                  <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/40 px-5 py-3">
                    <span className="text-xs text-muted-foreground">
                      {rolesChanged ? "Unsaved role changes" : "Role assignments up to date"}
                    </span>
                    <Button
                      size="sm"
                      disabled={
                        assignRolesMut.isPending || selectedRoles.length === 0 || !rolesChanged
                      }
                      onClick={() => assignRolesMut.mutate()}
                    >
                      {assignRolesMut.isPending ? "Saving..." : "Save Role Assignments"}
                    </Button>
                  </div>
                ) : null}
              </Card>
            </div>

            {/* Effective Permissions */}
            <Card className="overflow-hidden rounded-2xl shadow-sm">
              <CardHeader className="border-b border-border px-5 py-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <ShieldCheck className="h-4 w-4" />
                    </span>
                    <div>
                      <CardTitle className="text-[15px] font-bold text-foreground">
                        Effective Permissions
                      </CardTitle>
                      <CardDescription className="mt-0.5 text-xs">
                        Combined permission grants derived from all assigned roles.
                      </CardDescription>
                    </div>
                  </div>
                  <StatusBadge variant="neutral" className="tabular-nums">
                    {user.effective_permissions.length} total
                  </StatusBadge>
                </div>
              </CardHeader>
              <CardContent className="p-5">
                {user.effective_permissions.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No permissions granted.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {user.effective_permissions.map((p) => (
                      <StatusBadge key={p} variant="neutral" className="font-mono text-[11px]">
                        {p}
                      </StatusBadge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Recent Login History */}
            <Card className="overflow-hidden rounded-2xl shadow-sm">
              <CardHeader className="border-b border-border px-5 py-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <History className="h-4 w-4" />
                    </span>
                    <div>
                      <CardTitle className="text-[15px] font-bold text-foreground">
                        Recent Login History
                      </CardTitle>
                      <CardDescription className="mt-0.5 text-xs">
                        Authentication attempts recorded for this account.
                      </CardDescription>
                    </div>
                  </div>
                  <StatusBadge variant="neutral" className="tabular-nums">
                    {user.recent_login_attempts.length} entries
                  </StatusBadge>
                </div>
              </CardHeader>
              <DataTable
                columns={loginColumns}
                data={historyPagination.items}
                rowKey={(a) => a.id}
                emptyTitle="No login attempts recorded yet"
                emptyDescription="Sign-in activity will appear here once this user authenticates."
                className="rounded-none border-0 shadow-none"
              />
              {user.recent_login_attempts.length > 0 ? (
                <Pagination
                  className="border-t border-border"
                  page={historyPagination.page}
                  totalPages={historyPagination.totalPages}
                  totalItems={historyPagination.totalItems}
                  pageSize={historyPageSize}
                  onPageChange={setHistoryPage}
                  onPageSizeChange={(nextSize) => {
                    setHistoryPageSize(nextSize);
                    setHistoryPage(1);
                  }}
                />
              ) : null}
            </Card>
          </div>
        ) : null}

        <ConfirmDialog
          open={confirmAction !== null}
          onOpenChange={(open) => !open && setConfirmAction(null)}
          title={
            confirmAction === "suspend"
              ? "Suspend User Account"
              : confirmAction === "deactivate"
                ? "Deactivate User Account"
                : "Revoke All User Sessions"
          }
          description={
            confirmAction === "revoke_sessions"
              ? "All active devices for this user will be signed out immediately."
              : "This will immediately terminate all active sessions and block sign-in."
          }
          variant="destructive"
          isLoading={suspendMut.isPending || deactivateMut.isPending || revokeMut.isPending}
          onConfirm={() => {
            if (confirmAction === "suspend") suspendMut.mutate();
            else if (confirmAction === "deactivate") deactivateMut.mutate();
            else if (confirmAction === "revoke_sessions") revokeMut.mutate();
          }}
        >
          {confirmAction === "suspend" || confirmAction === "deactivate" ? (
            <div className="space-y-1.5">
              <label htmlFor="audit-reason" className="block text-xs font-medium text-foreground">
                Audit Reason
              </label>
              <Input
                id="audit-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Enter reason for this action..."
              />
            </div>
          ) : null}
        </ConfirmDialog>
      </AppShell>
    </RouteGuard>
  );
}
