"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthShell } from "@/features/auth/auth-shell";
import { resetPasswordSchema } from "@/schemas/auth";
import { ApiClientError } from "@/services/api-client";
import { authService } from "@/services/auth.service";

type Values = z.infer<typeof resetPasswordSchema>;

function ResetPasswordFormInner() {
  const searchParams = useSearchParams();
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      token: searchParams.get("token") ?? "",
      new_password: "",
      confirm_password: "",
    },
  });

  const onSubmit = async (values: Values) => {
    setError(null);
    try {
      await authService.resetPassword({
        token: values.token,
        new_password: values.new_password,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Reset failed.");
    }
  };

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-foreground">
          Your password has been reset and all previous sessions have been revoked.
        </p>
        <Button asChild className="w-full">
          <Link href="/login">Sign In with New Password</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="rp-token" className="text-sm font-medium">
          Reset Token
        </label>
        <Input id="rp-token" {...form.register("token")} />
        {form.formState.errors.token ? (
          <p className="text-xs text-destructive">{form.formState.errors.token.message}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="rp-pass" className="text-sm font-medium">
          New Password
        </label>
        <Input id="rp-pass" type="password" {...form.register("new_password")} />
        {form.formState.errors.new_password ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.new_password.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="rp-confirm" className="text-sm font-medium">
          Confirm Password
        </label>
        <Input id="rp-confirm" type="password" {...form.register("confirm_password")} />
        {form.formState.errors.confirm_password ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.confirm_password.message}
          </p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Resetting...
          </>
        ) : (
          "Reset Password"
        )}
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Reset Password"
      description="Enter your reset token and choose a strong new password."
    >
      <React.Suspense fallback={<div className="h-40" />}>
        <ResetPasswordFormInner />
      </React.Suspense>
    </AuthShell>
  );
}
