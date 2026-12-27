"use client";

import * as React from "react";
import Link from "next/link";

import { StatusBadge } from "@/components/ui/badge";
import { AuthShell } from "@/features/auth/auth-shell";
import { OtpLoginForm } from "@/features/auth/otp-login-form";
import { getAuthTranslations, type SupportedLanguage } from "@/lib/i18n";

export default function FarmerLoginPage() {
  const [language, setLanguage] = React.useState<SupportedLanguage>("hi");
  const t = getAuthTranslations(language);

  return (
    <AuthShell
      title={t.farmerLoginTitle}
      description={t.farmerLoginSubtitle}
      language={language}
      onLanguageChange={setLanguage}
      badge={<StatusBadge variant="success">किसान / Farmer</StatusBadge>}
    >
      <React.Suspense fallback={<div className="h-40" />}>
        <OtpLoginForm language={language} largeControls />
      </React.Suspense>

      <div className="mt-5 border-t pt-4 text-center text-xs text-muted-foreground">
        <Link href="/" className="font-medium text-primary hover:underline">
          {t.backToOverview}
        </Link>
      </div>
    </AuthShell>
  );
}
