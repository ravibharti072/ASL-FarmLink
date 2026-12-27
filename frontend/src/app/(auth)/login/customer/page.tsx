"use client";

import * as React from "react";
import Link from "next/link";

import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/features/auth/auth-shell";
import { OtpLoginForm } from "@/features/auth/otp-login-form";
import { PasswordLoginForm } from "@/features/auth/password-login-form";

export default function CustomerLoginPage() {
  const [mode, setMode] = React.useState<"password" | "otp">("password");

  return (
    <AuthShell
      title="Commercial Customer Portal"
      description="Access your organization orders, branches, and invoices."
      badge={<StatusBadge variant="success">B2B Buyers</StatusBadge>}
    >
      <div className="mb-4 grid grid-cols-2 gap-2 rounded-md bg-muted p-1">
        <Button
          type="button"
          size="sm"
          variant={mode === "password" ? "default" : "ghost"}
          onClick={() => setMode("password")}
        >
          Email / Password
        </Button>
        <Button
          type="button"
          size="sm"
          variant={mode === "otp" ? "default" : "ghost"}
          onClick={() => setMode("otp")}
        >
          Mobile OTP
        </Button>
      </div>

      <React.Suspense fallback={<div className="h-40" />}>
        {mode === "password" ? <PasswordLoginForm /> : <OtpLoginForm />}
      </React.Suspense>

      <div className="mt-5 border-t pt-4 text-center text-xs text-muted-foreground">
        <Link href="/login" className="font-medium text-primary hover:underline">
          Super Admin Sign In
        </Link>
      </div>
    </AuthShell>
  );
}
