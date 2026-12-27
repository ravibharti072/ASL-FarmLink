"use client";

import * as React from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthShell } from "@/features/auth/auth-shell";
import { forgotPasswordSchema } from "@/schemas/auth";
import { ApiClientError } from "@/services/api-client";
import { authService } from "@/services/auth.service";

type Values = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { identifier: "" },
  });

  const onSubmit = async (values: Values) => {
    setError(null);
    setMessage(null);
    try {
      const res = await authService.forgotPassword(values.identifier);
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Request failed.");
    }
  };

  return (
    <AuthShell
      title="Forgot Password"
      description="Enter your registered email or mobile number to request a password reset."
    >
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {error ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        ) : null}
        {message ? (
          <div className="rounded-md border border-secondary/40 bg-secondary/10 px-3 py-2 text-xs text-foreground">
            {message}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label htmlFor="fp-id" className="text-sm font-medium">
            Email or Mobile Number
          </label>
          <Input id="fp-id" {...form.register("identifier")} />
          {form.formState.errors.identifier ? (
            <p className="text-xs text-destructive">
              {form.formState.errors.identifier.message}
            </p>
          ) : null}
        </div>

        <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Submitting...
            </>
          ) : (
            "Request Reset"
          )}
        </Button>

        <div className="text-center text-xs">
          <Link href="/login" className="text-primary hover:underline">
            Back to Sign In
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
