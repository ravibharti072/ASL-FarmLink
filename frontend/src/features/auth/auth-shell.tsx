"use client";

import * as React from "react";
import Link from "next/link";
import { Languages } from "lucide-react";

import { AerostateLogo } from "@/components/shared/aerostate-logo";
import { SupplyChainBlueprintBg } from "@/components/shared/supply-chain-blueprint-bg";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getAuthTranslations, type SupportedLanguage } from "@/lib/i18n";

interface AuthShellProps {
  title: string;
  description: string;
  badge?: React.ReactNode;
  language?: SupportedLanguage;
  onLanguageChange?: (lang: SupportedLanguage) => void;
  children: React.ReactNode;
}

export function AuthShell({
  title,
  description,
  badge,
  language = "en",
  onLanguageChange,
  children,
}: AuthShellProps) {
  const t = getAuthTranslations(language);

  return (
    <div className="auth-light-surface relative flex min-h-screen flex-col items-center justify-center p-5">
      <SupplyChainBlueprintBg />

      {onLanguageChange ? (
        <div className="fixed right-4 top-4 z-20 flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onLanguageChange(language === "en" ? "hi" : "en")}
            className="gap-1.5 bg-card text-xs shadow-sm"
          >
            <Languages className="h-3.5 w-3.5" />
            {language === "en" ? t.switchToHindi : t.switchToEnglish}
          </Button>
        </div>
      ) : null}

      <div className="relative z-10 w-full max-w-[420px]">
        <Card className="rounded-[18px] border border-border bg-card shadow-[0_20px_50px_rgba(15,23,42,0.08)]">
          <CardContent className="px-7 py-[30px]">
            <div className="mb-5 flex items-center gap-3.5">
              <AerostateLogo size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-[20px] font-extrabold leading-tight tracking-tight text-foreground">
                    {title}
                  </h1>
                  {badge}
                </div>
                <p className="truncate text-[12.5px] font-semibold text-primary">
                  {description}
                </p>
              </div>
            </div>

            {children}
          </CardContent>
        </Card>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-medium text-muted-foreground">
          <Link href="/terms" className="hover:text-foreground hover:underline">
            Terms
          </Link>
          <span>·</span>
          <Link href="/privacy" className="hover:text-foreground hover:underline">
            Privacy
          </Link>
          <span>·</span>
          <Link href="/refund-policy" className="hover:text-foreground hover:underline">
            Refund Policy
          </Link>
        </div>
      </div>
    </div>
  );
}
