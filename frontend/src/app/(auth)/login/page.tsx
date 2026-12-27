"use client";

import * as React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

import { AuthShell } from "@/features/auth/auth-shell";
import { OtpLoginForm } from "@/features/auth/otp-login-form";
import { PasswordLoginForm } from "@/features/auth/password-login-form";

type LoginTab = "password" | "otp";

export default function AdminLoginPage() {
  const [activeTab, setActiveTab] = React.useState<LoginTab>("password");

  return (
    <AuthShell
      title="ASL-FarmLink"
      description="Super Admin Console Login"
    >
      <div
        role="tablist"
        aria-label="Login method"
        className="mb-[18px] grid grid-cols-2 gap-1.5 rounded-[10px] bg-muted p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "password"}
          onClick={() => setActiveTab("password")}
          className={`rounded-[7px] px-2.5 py-2 text-[12.5px] font-bold transition-all ${
            activeTab === "password"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Super Admin
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "otp"}
          onClick={() => setActiveTab("otp")}
          className={`rounded-[7px] px-2.5 py-2 text-[12.5px] font-bold transition-all ${
            activeTab === "otp"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Mobile OTP
        </button>
      </div>

      <React.Suspense fallback={<div className="h-40" />}>
        {activeTab === "password" ? (
          <PasswordLoginForm showForgotPassword={false} />
        ) : (
          <OtpLoginForm />
        )}
      </React.Suspense>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-border pt-3.5 text-[12.5px]">
        <Link
          href="/login/customer"
          className="inline-flex items-center gap-1.5 font-bold text-secondary hover:underline"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          Customer Portal →
        </Link>
        <Link
          href="/login/farmer"
          className="font-bold text-secondary hover:underline"
        >
          Farmer Portal (हिन्दी) →
        </Link>
      </div>
    </AuthShell>
  );
}
