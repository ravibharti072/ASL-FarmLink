"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthShell } from "@/features/auth/auth-shell";
import { acceptInvitationSchema } from "@/schemas/auth";
import { ApiClientError } from "@/services/api-client";
import { authService } from "@/services/auth.service";

type Values = z.infer<typeof acceptInvitationSchema>;

function AcceptInvitationInner() {
  const searchParams = useSearchParams();
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(acceptInvitationSchema),
    defaultValues: {
      token: searchParams.get("token") ?? "",
      password: "",
      confirm_password: "",
      preferred_language: "en",
    },
  });

  const onSubmit = async (values: Values) => {
    setError(null);
    try {
      await authService.acceptInvitation({
        token: values.token,
        password: values.password,
        preferred_language: values.preferred_language,
      });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to accept invitation.",
      );
    }
  };

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-foreground">
          Your account is now active with the roles assigned by your administrator.
        </p>
        <Button asChild className="w-full">
          <Link href="/login">Proceed to Sign In</Link>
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
        <label htmlFor="inv-token" className="text-sm font-medium">
          Invitation Token
        </label>
        <Input id="inv-token" {...form.register("token")} />
        {form.formState.errors.token ? (
          <p className="text-xs text-destructive">{form.formState.errors.token.message}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="inv-pass" className="text-sm font-medium">
          Create Strong Password
        </label>
        <Input id="inv-pass" type="password" {...form.register("password")} />
        {form.formState.errors.password ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.password.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="inv-confirm" className="text-sm font-medium">
          Confirm Password
        </label>
        <Input id="inv-confirm" type="password" {...form.register("confirm_password")} />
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
            Activating Account...
          </>
        ) : (
          "Activate Account"
        )}
      </Button>
    </form>
  );
}

export default function AcceptInvitationPage() {
  return (
    <AuthShell
      title="Accept Staff Invitation"
      description="Set your password to activate your ASL FarmLink account."
      badge={<StatusBadge variant="default">Invitation Onboarding</StatusBadge>}
    >
      <React.Suspense fallback={<div className="h-40" />}>
        <AcceptInvitationInner />
      </React.Suspense>
    </AuthShell>
  );
}
