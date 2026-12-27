import * as React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type KpiTheme = "teal" | "blue" | "amber" | "green" | "red";

const THEME_CLASSES: Record<KpiTheme, string> = {
  teal: "bg-primary/10 text-primary",
  blue: "bg-secondary/10 text-secondary",
  amber: "bg-warning/15 text-warning",
  green: "bg-success/10 text-success",
  red: "bg-destructive/10 text-destructive",
};

interface KpiCardProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  href?: string;
  helperText?: string;
  theme?: KpiTheme;
  variant?: "default" | "hero";
  valueClassName?: string;
}

export function KpiCard({
  label,
  value,
  icon: Icon,
  href,
  helperText,
  theme = "teal",
  variant = "default",
  valueClassName,
}: KpiCardProps) {
  const isHero = variant === "hero";

  const inner = (
    <Card
      className={cn(
        "h-full rounded-2xl border transition-all duration-150 hover:-translate-y-px",
        isHero
          ? "aerostate-hero-card border-transparent"
          : "bg-card text-card-foreground shadow-sm hover:border-border/80 hover:shadow-md",
        href && "cursor-pointer",
      )}
    >
      <CardContent className="flex h-full min-h-[112px] flex-col justify-between p-5">
        <div className="flex items-start justify-between gap-2">
          <span
            className={cn(
              "truncate text-[11px] font-semibold uppercase tracking-wider",
              isHero ? "text-primary-foreground/80" : "text-muted-foreground",
            )}
            title={label}
          >
            {label}
          </span>
          <div
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
              isHero ? "bg-white/15 text-white" : THEME_CLASSES[theme],
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
        </div>

        <div className="mt-3">
          <p
            className={cn(
              "truncate text-2xl font-extrabold tracking-tight tabular-nums",
              valueClassName,
            )}
            title={String(value)}
          >
            {value}
          </p>
          {helperText ? (
            <p
              className={cn(
                "mt-1 truncate text-xs",
                isHero ? "text-primary-foreground/75" : "text-muted-foreground",
              )}
            >
              {helperText}
            </p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );

  return href ? (
    <Link href={href} className="block h-full">
      {inner}
    </Link>
  ) : (
    inner
  );
}
