"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, ShieldCheck } from "lucide-react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import {
  getPortalHomeForUser,
  sanitizeRedirectPath,
  useAuth,
} from "@/components/providers/auth-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthShell } from "@/features/auth/auth-shell";
import { mfaCodeSchema } from "@/schemas/auth";
import { ApiClientError } from "@/services/api-client";
import { authService } from "@/services/auth.service";

type Values = z.infer<typeof mfaCodeSchema>;

function MFAVerifyInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, refetchMe } = useAuth();
  const [error, setError] = React.useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(mfaCodeSchema),
    defaultValues: { code: "" },
  });

  const onSubmit = async (values: Values) => {
    setError(null);
    try {
      await authService.verifyMfa(values.code);
      await refetchMe();
      const safe = sanitizeRedirectPath(searchParams.get("redirect"));
      router.push(safe ?? (user ? getPortalHomeForUser(user) : "/admin"));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Invalid MFA code.");
    }
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="mfa-code" className="text-sm font-medium">
          Authenticator Code or Recovery Code
        </label>
        <Input
          id="mfa-code"
          placeholder="123456 or XXXX-XXXX"
          className="tracking-widest"
          {...form.register("code")}
        />
        {form.formState.errors.code ? (
          <p className="text-xs text-destructive">{form.formState.errors.code.message}</p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Verifying...
          </>
        ) : (
          <>
            <ShieldCheck className="h-4 w-4" />
            Verify MFA
          </>
        )}
      </Button>
    </form>
  );
}

export default function MFAVerifyPage() {
  return (
    <AuthShell
      title="Two-Factor Verification"
      description="Enter the 6-digit code from your authenticator app or a single-use recovery code."
      badge={<StatusBadge variant="default">MFA Required</StatusBadge>}
    >
      <React.Suspense fallback={<div className="h-32" />}>
        <MFAVerifyInner />
      </React.Suspense>
    </AuthShell>
  );
}
