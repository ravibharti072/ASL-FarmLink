"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Eye,
  MoreVertical,
  Power,
  ShieldCheck,
  UserCog,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorState } from "@/components/shared/error-state";
import { KpiCard } from "@/components/shared/kpi-card";
import { Pagination } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { CreateUserDialog } from "@/features/users/create-user-dialog";
import { cn, formatBusinessDateTime } from "@/lib/utils";
import { rolesService } from "@/services/roles.service";
import { usersService } from "@/services/users.service";
import type { UserListItem } from "@/types/auth";

function statusVariant(status: string) {
  switch (status) {
    case "active":
      return "success";
    case "suspended":
    case "deactivated":
      return "destructive";
    case "pending_approval":
    case "pending_verification":
    case "invited":
      return "warning";
    default:
      return "neutral";
  }
}

export default function UsersPage() {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState("");
  const [category, setCategory] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [roleId, setRoleId] = React.useState("all");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [createOpen, setCreateOpen] = React.useState(false);

  const [confirmState, setConfirmState] = React.useState<{
    user: UserListItem;
    action: "activate" | "suspend" | "deactivate";
  } | null>(null);
  const [reason, setReason] = React.useState("Administrative security action");

  const summaryQuery = useQuery({
    queryKey: ["admin-users-summary"],
    queryFn: async () => {
      const [all, active, invited, suspended, deactivated, admins, staff] =
        await Promise.all([
          usersService.list({ page: 1, page_size: 1 }),
          usersService.list({ status: "active", page: 1, page_size: 1 }),
          usersService.list({ status: "invited", page: 1, page_size: 1 }),
          usersService.list({ status: "suspended", page: 1, page_size: 1 }),
          usersService.list({ status: "deactivated", page: 1, page_size: 1 }),
          usersService.list({ category: "platform_admin", page: 1, page_size: 1 }),
          usersService.list({ category: "internal_staff", page: 1, page_size: 1 }),
        ]);
      return {
        total: all.meta.total_items,
        active: active.meta.total_items,
        invited: invited.meta.total_items,
        suspended: suspended.meta.total_items,
        inactive: suspended.meta.total_items + deactivated.meta.total_items,
        internalStaff: admins.meta.total_items + staff.meta.total_items,
      };
    },
    staleTime: 30_000,
  });

  const usersQuery = useQuery({
    queryKey: ["admin-users", { search, category, statusFilter, roleId, page, pageSize }],
    queryFn: () =>
      usersService.list({
        search: search || undefined,
        category: category === "all" ? undefined : category,
        status: statusFilter === "all" ? undefined : statusFilter,
        role_id: roleId === "all" ? undefined : roleId,
        page,
        page_size: pageSize,
      }),
  });

  const rolesQuery = useQuery({
    queryKey: ["admin-roles"],
    queryFn: rolesService.listRoles,
  });

  const refreshUsers = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-users-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-users-limits"] });
  };

  const statusActionMutation = useMutation({
    mutationFn: async (vars: {
      user: UserListItem;
      action: "activate" | "suspend" | "deactivate";
      reason: string;
    }) => {
      if (vars.action === "activate") {
        return usersService.activate(vars.user.id);
      }
      if (vars.action === "suspend") {
        return usersService.suspend(vars.user.id, vars.reason);
      }
      return usersService.deactivate(vars.user.id, vars.reason);
    },
    onSuccess: (_res, vars) => {
      refreshUsers();
      setConfirmState(null);
      setReason("Administrative security action");
      notify({
        title:
          vars.action === "activate"
            ? "Account activated"
            : vars.action === "suspend"
              ? "Account suspended"
              : "Account deactivated",
        variant:
          vars.action === "activate"
            ? "success"
            : vars.action === "suspend"
              ? "warning"
              : "destructive",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Action failed", description: err.message, variant: "destructive" });
    },
  });

  const columns: DataTableColumn<UserListItem>[] = [
    {
      key: "name",
      header: "User",
      className: "w-[24%]",
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground" title={row.full_name}>
            {row.full_name}
          </p>
          <p
            className="truncate text-xs text-muted-foreground"
            title={row.email ?? row.mobile_number ?? "No contact"}
          >
            {row.email ?? row.mobile_number ?? "No contact"}
          </p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      className: "w-[13%] whitespace-nowrap",
      render: (row) => (
        <span className="capitalize text-muted-foreground">
          {row.account_category.replace(/_/g, " ")}
        </span>
      ),
    },
    {
      key: "roles",
      header: "Roles",
      className: "w-[17%]",
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.roles.length > 0 ? (
            row.roles.map((r) => (
              <StatusBadge key={r.id} variant="neutral">
                {r.name}
              </StatusBadge>
            ))
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-[12%] whitespace-nowrap",
      render: (row) => (
        <StatusBadge variant={statusVariant(row.status)} className="capitalize">
          {row.status.replace(/_/g, " ")}
        </StatusBadge>
      ),
    },
    {
      key: "mfa",
      header: "MFA",
      className: "w-[10%] whitespace-nowrap",
      render: (row) =>
        row.mfa_enabled ? (
          <StatusBadge variant="success">
            <ShieldCheck className="h-3 w-3" />
            Enabled
          </StatusBadge>
        ) : (
          <StatusBadge variant="neutral">Off</StatusBadge>
        ),
    },
    {
      key: "last_login",
      header: "Last Login",
      className: "w-[16%] whitespace-nowrap",
      render: (row) => (
        <span className="tabular-nums text-muted-foreground">
          {row.last_login_at ? formatBusinessDateTime(row.last_login_at) : "Never"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "w-[8%] whitespace-nowrap text-center",
      render: (row) => (
        <div className="flex justify-center">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-lg"
                aria-label={`Actions for ${row.full_name}`}
              >
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem asChild>
                <Link href={`/admin/users/${row.id}`} className="cursor-pointer">
                  <Eye className="h-3.5 w-3.5" />
                  Manage
                </Link>
              </DropdownMenuItem>
              {hasPermission("users.update") && row.status !== "active" ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      setReason("Administrative security action");
                      setConfirmState({ user: row, action: "activate" });
                    }}
                    className="cursor-pointer text-primary focus:text-primary"
                  >
                    <Power className="h-3.5 w-3.5" />
                    Activate
                  </DropdownMenuItem>
                </>
              ) : null}
              {hasPermission("users.deactivate") && row.status === "active" ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      setReason("Administrative security action");
                      setConfirmState({ user: row, action: "suspend" });
                    }}
                    className="cursor-pointer text-warning focus:text-warning"
                  >
                    <Power className="h-3.5 w-3.5" />
                    Suspend
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      setReason("Administrative security action");
                      setConfirmState({ user: row, action: "deactivate" });
                    }}
                    className="cursor-pointer text-destructive focus:text-destructive"
                  >
                    <Power className="h-3.5 w-3.5" />
                    Deactivate
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  const summary = summaryQuery.data;
  const statusTabs = [
    { key: "all", label: "All", count: summary?.total ?? 0 },
    { key: "active", label: "Active", count: summary?.active ?? 0 },
    { key: "invited", label: "Invited", count: summary?.invited ?? 0 },
    { key: "suspended", label: "Suspended", count: summary?.suspended ?? 0 },
  ];

  return (
    <RouteGuard requiredPermissions={["users.read"]}>
      <AppShell>
        {/* Flat title row matching Farmers / Customers / Products */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
            Users
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {hasPermission("users.create") ? (
              <Button type="button" onClick={() => setCreateOpen(true)}>
                <UserPlus className="h-4 w-4" />
                Create User
              </Button>
            ) : null}
          </div>
        </div>

        {/* 4-column KPI strip with signature teal hero card */}
        {summaryQuery.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
          </div>
        ) : summary ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Users"
              value={summary.total}
              icon={Users}
              variant="hero"
            />
            <KpiCard
              label="Active Users"
              value={summary.active}
              icon={CheckCircle2}
              theme="green"
            />
            <KpiCard
              label="Inactive Users"
              value={summary.inactive}
              icon={UserX}
              theme="amber"
            />
            <KpiCard
              label="Internal Staff"
              value={summary.internalStaff}
              icon={UserCog}
              theme="teal"
            />
          </div>
        ) : null}

        {/* Unified directory card with segmented tabs & full-width filter toolbar */}
        {usersQuery.isError ? (
          <ErrorState
            message={usersQuery.error.message}
            onRetry={() => void usersQuery.refetch()}
          />
        ) : (
          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Users className="h-5 w-5 shrink-0 text-primary" />
                <h2 className="text-lg font-bold leading-tight text-foreground">
                  User Directory
                </h2>
              </div>

              <div className="inline-flex items-center gap-1 rounded-xl bg-muted p-1">
                {statusTabs.map((tab) => {
                  const active = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setStatusFilter(tab.key);
                        setPage(1);
                      }}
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

            <div className="grid gap-3 border-b border-border px-5 py-3 sm:grid-cols-[1fr_180px_180px_180px]">
              <SearchInput
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  setPage(1);
                }}
                placeholder="Search name, email or mobile"
                className="w-full"
              />

              <Select
                value={category}
                onValueChange={(val) => {
                  setCategory(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Users" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Users</SelectItem>
                  <SelectItem value="platform_admin">Super Admin</SelectItem>
                  <SelectItem value="internal_staff">Internal Staff</SelectItem>
                  <SelectItem value="customer">Customer</SelectItem>
                  <SelectItem value="farmer">Farmer</SelectItem>
                  <SelectItem value="driver">Driver</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="invited">Invited</SelectItem>
                  <SelectItem value="pending_verification">Pending Verification</SelectItem>
                  <SelectItem value="pending_approval">Pending Approval</SelectItem>
                  <SelectItem value="suspended">Suspended</SelectItem>
                  <SelectItem value="deactivated">Deactivated</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={roleId}
                onValueChange={(val) => {
                  setRoleId(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Roles" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  {(rolesQuery.data ?? []).map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DataTable
              columns={columns}
              data={usersQuery.data?.data ?? []}
              rowKey={(r) => r.id}
              isLoading={usersQuery.isLoading}
              emptyTitle="No matching users"
              emptyDescription="Adjust your search or filters to find matching users."
              className="rounded-none border-0 shadow-none"
            />

            {usersQuery.data && usersQuery.data.data.length > 0 ? (
              <Pagination
                className="border-t border-border"
                page={usersQuery.data.meta.page}
                totalPages={usersQuery.data.meta.total_pages}
                totalItems={usersQuery.data.meta.total_items}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            ) : null}
          </Card>
        )}

        <ConfirmDialog
          open={Boolean(confirmState)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setConfirmState(null);
          }}
          title={
            confirmState?.action === "activate"
              ? "Activate User Account"
              : confirmState?.action === "suspend"
                ? "Suspend User Account"
                : "Deactivate User Account"
          }
          description={
            confirmState?.action === "activate"
              ? `${confirmState.user.full_name} will regain access according to their assigned roles.`
              : `This will immediately terminate active sessions for ${confirmState?.user.full_name ?? "this user"} and block sign-in.`
          }
          variant={confirmState?.action === "activate" ? "default" : "destructive"}
          isLoading={statusActionMutation.isPending}
          onConfirm={() => {
            if (confirmState) {
              statusActionMutation.mutate({
                user: confirmState.user,
                action: confirmState.action,
                reason: reason.trim() || "Administrative security action",
              });
            }
          }}
        >
          {confirmState?.action === "suspend" || confirmState?.action === "deactivate" ? (
            <div className="space-y-1.5">
              <label
                htmlFor="user-status-reason"
                className="block text-xs font-medium text-foreground"
              >
                Audit Reason
              </label>
              <Input
                id="user-status-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Enter reason for this action..."
              />
            </div>
          ) : null}
        </ConfirmDialog>

        <CreateUserDialog open={createOpen} onOpenChange={setCreateOpen} />
      </AppShell>
    </RouteGuard>
  );
}
