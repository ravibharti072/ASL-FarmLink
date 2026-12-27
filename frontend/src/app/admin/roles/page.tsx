"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, KeyRound, Plus } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { rolesService } from "@/services/roles.service";
import type { PermissionItem, RoleItem } from "@/types/auth";

export default function RolesPermissionsPage() {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [selectedRole, setSelectedRole] = React.useState<RoleItem | null>(null);
  const [selectedCodes, setSelectedCodes] = React.useState<string[]>([]);
  const [permSearch, setPermSearch] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newSlug, setNewSlug] = React.useState("");
  const [newDesc, setNewDesc] = React.useState("");

  const rolesQuery = useQuery({
    queryKey: ["admin-roles"],
    queryFn: rolesService.listRoles,
  });

  const permsQuery = useQuery({
    queryKey: ["admin-permissions"],
    queryFn: rolesService.listPermissions,
  });

  React.useEffect(() => {
    if (rolesQuery.data && rolesQuery.data.length > 0 && !selectedRole) {
      const first = rolesQuery.data[0]!;
      setSelectedRole(first);
      setSelectedCodes(first.permissions.map((p) => p.code));
    }
  }, [rolesQuery.data, selectedRole]);

  const updatePermsMut = useMutation({
    mutationFn: () =>
      rolesService.updateRolePermissions(selectedRole!.id, selectedCodes),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-roles"] });
      notify({ title: "Role permissions updated", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Failed to update permissions", description: err.message, variant: "destructive" }),
  });

  const createRoleMut = useMutation({
    mutationFn: rolesService.createRole,
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-roles"] });
      setCreateOpen(false);
      setNewName("");
      setNewSlug("");
      setNewDesc("");
      setSelectedRole(created);
      setSelectedCodes(created.permissions.map((p) => p.code));
      notify({ title: "Custom role created", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Failed to create role", description: err.message, variant: "destructive" }),
  });

  const groupedPermissions = React.useMemo(() => {
    const groups: Record<string, PermissionItem[]> = {};
    const q = permSearch.trim().toLowerCase();
    for (const p of permsQuery.data ?? []) {
      if (
        q &&
        !p.code.toLowerCase().includes(q) &&
        !p.name.toLowerCase().includes(q) &&
        !p.group_name.toLowerCase().includes(q)
      ) {
        continue;
      }
      if (!groups[p.group_name]) groups[p.group_name] = [];
      groups[p.group_name]!.push(p);
    }
    return groups;
  }, [permsQuery.data, permSearch]);

  const isSuperAdminRole = selectedRole?.slug === "super_admin";

  return (
    <RouteGuard requiredPermissions={["roles.read", "permissions.read"]}>
      <AppShell>
        <PageHeader
          title="Roles & Permissions"
          description="Configure system and custom staff roles with granular permission matrices."
          actions={
            hasPermission("roles.create") ? (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Create Custom Role
              </Button>
            ) : null
          }
        />

        {rolesQuery.isError ? (
          <ErrorState
            message={rolesQuery.error.message}
            onRetry={() => void rolesQuery.refetch()}
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-4">
              {(rolesQuery.data ?? []).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedRole(r);
                    setSelectedCodes(r.permissions.map((p) => p.code));
                  }}
                  className={`w-full rounded-lg border p-4 text-left transition-colors ${
                    selectedRole?.id === r.id
                      ? "border-primary bg-primary/5"
                      : "bg-card hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">{r.name}</span>
                    <StatusBadge variant={r.is_system ? "default" : "neutral"}>
                      {r.is_system ? "System" : "Custom"}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{r.description}</p>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {r.user_count} assigned user(s) · {r.permissions.length} permission(s)
                  </p>
                </button>
              ))}
            </div>

            <div className="lg:col-span-8">
              {selectedRole ? (
                <DashboardCard
                  title={`${selectedRole.name} — Permission Matrix`}
                  description={selectedRole.description ?? undefined}
                  icon={<KeyRound className="h-4 w-4" />}
                  action={
                    hasPermission("roles.update") && !isSuperAdminRole ? (
                      <Button
                        size="sm"
                        disabled={updatePermsMut.isPending}
                        onClick={() => updatePermsMut.mutate()}
                      >
                        {updatePermsMut.isPending ? "Saving..." : "Save Permissions"}
                      </Button>
                    ) : null
                  }
                >
                  <div className="space-y-4">
                    {isSuperAdminRole ? (
                      <div className="rounded-md border border-accent/40 bg-accent/10 p-3 text-xs text-foreground">
                        Super Admin is a protected system role and retains all platform permissions.
                      </div>
                    ) : null}

                    <SearchInput
                      value={permSearch}
                      onChange={setPermSearch}
                      placeholder="Filter permissions by group, name, or code..."
                    />

                    <div className="space-y-4">
                      {Object.entries(groupedPermissions).map(([group, items]) => (
                        <div key={group} className="rounded-md border p-3">
                          <div className="mb-2 flex items-center justify-between">
                            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                              {group}
                            </h4>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {items.map((p) => {
                              const checked = selectedCodes.includes(p.code);
                              return (
                                <label
                                  key={p.id}
                                  className="flex items-start gap-2 rounded border bg-background p-2 text-xs"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!hasPermission("roles.update") || isSuperAdminRole}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setSelectedCodes((prev) => [...prev, p.code]);
                                      } else {
                                        setSelectedCodes((prev) =>
                                          prev.filter((c) => c !== p.code),
                                        );
                                      }
                                    }}
                                    className="mt-0.5"
                                  />
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-1.5 font-medium">
                                      <span>{p.name}</span>
                                      {p.is_high_risk ? (
                                        <AlertTriangle
                                          className="h-3 w-3 text-accent"
                                          aria-label="High-risk permission"
                                        />
                                      ) : null}
                                    </div>
                                    <p className="font-mono text-[10px] text-muted-foreground">
                                      {p.code}
                                    </p>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </DashboardCard>
              ) : null}
            </div>
          </div>
        )}

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Custom Staff Role</DialogTitle>
              <DialogDescription>
                Define a new role and configure its permissions in the matrix.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createRoleMut.mutate({
                  name: newName,
                  slug: newSlug,
                  description: newDesc || undefined,
                  category: "internal_staff",
                  permission_codes: [],
                });
              }}
              className="space-y-3"
            >
              <div className="space-y-1">
                <label className="text-xs font-medium">Role Name</label>
                <Input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Regional Procurement Lead"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Role Slug</label>
                <Input
                  required
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                  placeholder="regional_procurement_lead"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Description</label>
                <Input
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Manages procurement in assigned region"
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createRoleMut.isPending}>
                  {createRoleMut.isPending ? "Creating..." : "Create Role"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </AppShell>
    </RouteGuard>
  );
}
