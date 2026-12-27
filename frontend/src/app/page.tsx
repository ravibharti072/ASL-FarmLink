"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LogIn, ShieldCheck, Sprout, Building2 } from "lucide-react";

import { ThemeSwitcher } from "@/components/layouts/theme-switcher";
import { getPortalHomeForUser, useAuth } from "@/components/providers/auth-provider";
import { AerostateLogo } from "@/components/shared/aerostate-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const HIGHLIGHTS = [
  {
    title: "Super Admin",
    description: "Manage orders, procurement, farmers, customers, catalog, and pricing in one console.",
    href: "/login",
    cta: "Admin Login",
    icon: ShieldCheck,
  },
  {
    title: "Customer",
    description: "Browse fresh produce, place bulk orders, and track commercial deliveries.",
    href: "/login/customer",
    cta: "Customer Login",
    icon: Building2,
  },
  {
    title: "Farmer",
    description: "Share harvest availability, confirm purchase orders, and manage your profile.",
    href: "/login/farmer",
    cta: "Farmer Login (हिन्दी)",
    icon: Sprout,
  },
];

export default function HomePage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading } = useAuth();

  React.useEffect(() => {
    if (!isLoading && isAuthenticated && user) {
      router.replace(getPortalHomeForUser(user));
    }
  }, [isLoading, isAuthenticated, user, router]);

  if (!isLoading && isAuthenticated && user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Redirecting to your portal...
      </div>
    );
  }

  return (
    <div className="aerostate-ambient-bg flex min-h-screen flex-col text-foreground">
      <header className="relative z-10 border-b bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <AerostateLogo size="md" />
            <div className="flex flex-col">
              <span className="text-sm font-bold leading-none">ASL FarmLink</span>
              <span className="mt-1 text-[11px] leading-none text-muted-foreground">
                Aerostate Lab
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeSwitcher />
            <Button asChild size="sm">
              <Link href="/login">
                <LogIn className="mr-1.5 h-4 w-4" />
                Sign In
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-10 px-4 py-12 sm:px-6">
        <section className="mx-auto max-w-2xl space-y-5 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
            Managed B2B Agricultural Supply Chain
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Connecting Farms. Empowering Businesses.
          </h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Sign in to access your ASL FarmLink portal as Super Admin, Customer, or Farmer.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button asChild size="lg">
              <Link href="/login">
                Super Admin Login
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title} className="flex flex-col bg-card">
                <CardHeader className="pb-2">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                  <CardDescription>{item.description}</CardDescription>
                  <Link
                    href={item.href}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    {item.cta}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </section>
      </main>

      <footer className="relative z-10 border-t bg-card/60 py-4 text-center text-xs text-muted-foreground">
        ASL FarmLink · Aerostate Lab
      </footer>
    </div>
  );
}
