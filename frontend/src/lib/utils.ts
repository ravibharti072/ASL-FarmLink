import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

import { env } from "@/config/env";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatBusinessDateTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: env.defaultTimezone,
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(date);
}

export function todayBusinessISO(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: env.defaultTimezone,
  }).format(new Date());
}

export function addDaysBusinessISO(days: number): string {
  const target = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: env.defaultTimezone,
  }).format(target);
}
