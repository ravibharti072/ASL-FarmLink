"use client";

import * as React from "react";
import { Clock, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: string;
  kicker?: string;
  icon?: LucideIcon;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  showClock?: boolean;
  className?: string;
}

export function PageHeader({
  title,
  description,
  kicker,
  icon: Icon,
  badge,
  actions,
  showClock = false,
  className,
}: PageHeaderProps) {
  const [now, setNow] = React.useState<Date | null>(null);

  React.useEffect(() => {
    if (!showClock) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [showClock]);

  return (
    <header
      className={cn(
        "flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card px-6 py-4 shadow-[0_2px_10px_rgba(0,0,0,0.03)]",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        {Icon ? (
          <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[14px] bg-secondary/10 text-secondary">
            <Icon className="h-6 w-6" />
          </div>
        ) : null}
        <div className="min-w-0">
          {kicker ? (
            <p className="mb-0.5 text-[11px] font-extrabold uppercase tracking-wider text-secondary">
              {kicker}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[21px] font-extrabold leading-tight tracking-tight text-foreground">
              {title}
            </h1>
            {badge}
          </div>
          {description ? (
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">{description}</p>
          ) : null}
        </div>
      </div>

      {actions || showClock ? (
        <div className="flex flex-wrap items-center gap-2.5">
          {actions}
          {showClock && now ? (
            <div className="inline-flex h-[38px] items-center gap-2 rounded-lg border border-input bg-muted/40 px-3 tabular-nums">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-secondary/10 text-secondary">
                <Clock className="h-3.5 w-3.5" />
              </span>
              <span className="text-[11px] font-bold uppercase text-muted-foreground">
                {now.toLocaleDateString("en-GB", {
                  timeZone: "Asia/Kolkata",
                  weekday: "short",
                  day: "2-digit",
                  month: "short",
                })}
              </span>
              <span className="text-xs font-bold text-foreground">
                {now.toLocaleTimeString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
