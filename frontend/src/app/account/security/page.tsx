"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Laptop, LogOut, ShieldCheck, User } from "lucide-react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { AppShell } from "@/components/layouts/app-shell";
import { authKeys, useAuth } from "@/components/providers/auth-provider";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatBusinessDateTime } from "@/lib/utils";
import { changePasswordSchema } from "@/schemas/auth";
import { authService } from "@/services/auth.service";

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

export default function AccountSecurityPage() {
  const { user, logoutAll } = useAuth();
  const { notify } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const sessionsQuery = useQuery({
    queryKey: authKeys.sessions,
    queryFn: authService.listSessions,
  });

  const pwdForm = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { current_password: "", new_password: "", confirm_password: "" },
  });

  const changePwdMut = useMutation({
    mutationFn: (v: ChangePasswordValues) =>
      authService.changePassword({
        current_password: v.current_password,
        new_password: v.new_password,
      }),
    onSuccess: () => {
      pwdForm.reset();
      void queryClient.invalidateQueries({ queryKey: authKeys.sessions });
      notify({ title: "Password updated", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const revokeDeviceMut = useMutation({
    mutationFn: authService.revokeSession,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: authKeys.sessions });
      notify({ title: "Device signed out", variant: "success" });
    },
  });

  return (
    <RouteGuard>
      <AppShell>
        <PageHeader
          title="Profile & Account Security"
          description="Manage your password, two-factor authentication, and active sessions."
        />

        <div className="grid gap-6 lg:grid-cols-2">
          <DashboardCard title="Account Overview" icon={<User className="h-4 w-4" />}>
            {user ? (
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">Full Name</dt>
                  <dd className="font-medium">{user.full_name}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Category</dt>
                  <dd className="font-medium capitalize">
                    {user.account_category.replace(/_/g, " ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Email</dt>
                  <dd className="font-medium">{user.email ?? "Not set"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Mobile</dt>
                  <dd className="font-medium">{user.mobile_number ?? "Not set"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Preferred Language</dt>
                  <dd className="font-medium uppercase">{user.preferred_language}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">MFA Status</dt>
                  <dd>
                    <StatusBadge variant={user.mfa_enabled ? "success" : "neutral"}>
                      {user.mfa_enabled ? "Enabled" : "Not Enabled"}
                    </StatusBadge>
                  </dd>
                </div>
              </dl>
            ) : null}

            <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
              <Button asChild size="sm" variant="outline">
                <Link href="/mfa-setup">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {user?.mfa_enabled ? "Reconfigure MFA" : "Enable Two-Factor Auth"}
                </Link>
              </Button>
            </div>
          </DashboardCard>

          <DashboardCard title="Change Password" icon={<KeyRound className="h-4 w-4" />}>
            <form
              onSubmit={pwdForm.handleSubmit((v) => changePwdMut.mutate(v))}
              className="space-y-3"
              noValidate
            >
              <div className="space-y-1">
                <label className="text-xs font-medium">Current Password</label>
                <Input type="password" {...pwdForm.register("current_password")} />
                {pwdForm.formState.errors.current_password ? (
                  <p role="alert" className="text-xs text-destructive">
                    {pwdForm.formState.errors.current_password.message}
                  </p>
                ) : null}
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">New Password</label>
                <Input type="password" {...pwdForm.register("new_password")} />
                {pwdForm.formState.errors.new_password ? (
                  <p role="alert" className="text-xs text-destructive">
                    {pwdForm.formState.errors.new_password.message}
                  </p>
                ) : null}
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Confirm New Password</label>
                <Input type="password" {...pwdForm.register("confirm_password")} />
                {pwdForm.formState.errors.confirm_password ? (
                  <p role="alert" className="text-xs text-destructive">
                    {pwdForm.formState.errors.confirm_password.message}
                  </p>
                ) : null}
              </div>
              <Button type="submit" size="sm" disabled={changePwdMut.isPending}>
                {changePwdMut.isPending ? "Updating..." : "Update Password"}
              </Button>
            </form>
          </DashboardCard>
        </div>

        <DashboardCard
          title="Active Devices & Sessions"
          description="Monitor and revoke signed-in sessions."
          icon={<Laptop className="h-4 w-4" />}
          action={
            <Button
              variant="destructive"
              size="sm"
              onClick={async () => {
                await logoutAll();
                router.push("/login");
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout All Devices
            </Button>
          }
        >
          <div className="space-y-2">
            {(sessionsQuery.data ?? []).map((s) => (
              <div
                key={s.id}
                className="flex flex-col justify-between gap-2 rounded-md border p-3 text-xs sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{s.device_info ?? "Unknown device"}</span>
                    {s.is_current ? <StatusBadge variant="success">Current</StatusBadge> : null}
                  </div>
                  <p className="mt-0.5 text-muted-foreground">
                    IP: {s.ip_address ?? "Unknown"} · Last active:{" "}
                    {formatBusinessDateTime(s.last_active_at)}
                  </p>
                </div>
                {!s.is_current ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => revokeDeviceMut.mutate(s.id)}
                  >
                    Revoke
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </DashboardCard>
      </AppShell>
    </RouteGuard>
  );
}
