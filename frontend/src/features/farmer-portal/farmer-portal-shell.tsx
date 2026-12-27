"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, Languages, LogOut, Sprout, User } from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { AerostateLogo } from "@/components/shared/aerostate-logo";
import { RouteGuard } from "@/components/shared/route-guard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type FarmerLang = "hi" | "en";

export function useFarmerLang(): [FarmerLang, (l: FarmerLang) => void] {
  const [lang, setLangState] = React.useState<FarmerLang>("hi");
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("asl_farmer_lang");
      if (saved === "en" || saved === "hi") setLangState(saved);
    }
  }, []);
  const setLang = (next: FarmerLang) => {
    setLangState(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("asl_farmer_lang", next);
    }
  };
  return [lang, setLang];
}

export function FarmerPortalShell({
  children,
  lang,
  onToggleLang,
}: {
  children: React.ReactNode;
  lang: FarmerLang;
  onToggleLang: () => void;
}) {
  const pathname = usePathname();
  const { logout } = useAuth();

  const navItems = [
    {
      href: "/farmer",
      label: lang === "hi" ? "खरीद ऑर्डर" : "Purchase Orders",
      icon: ClipboardList,
    },
    {
      href: "/farmer/availability",
      label: lang === "hi" ? "उपलब्ध उपज" : "My Produce",
      icon: Sprout,
    },
    {
      href: "/farmer/profile",
      label: lang === "hi" ? "प्रोफ़ाइल" : "Profile",
      icon: User,
    },
  ];

  return (
    <RouteGuard
      allowedCategories={["platform_admin", "farmer"]}
      loginPath="/login/farmer"
    >
      <div className="min-h-screen bg-background text-foreground">
        <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
            <Link href="/farmer" className="flex items-center gap-2.5">
              <AerostateLogo size="sm" />
              <div>
                <div className="text-sm font-bold leading-tight">ASL FarmLink</div>
                <div className="text-[11px] text-muted-foreground">
                  {lang === "hi" ? "किसान पोर्टल" : "Farmer Portal"}
                </div>
              </div>
            </Link>

            <nav className="hidden items-center gap-1 sm:flex">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/farmer"
                    ? pathname === "/farmer"
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                      active
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={onToggleLang}>
                <Languages className="mr-1.5 h-4 w-4" />
                {lang === "hi" ? "English" : "हिंदी"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => void logout()}>
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <nav className="grid grid-cols-3 border-t bg-card sm:hidden">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/farmer"
                  ? pathname === "/farmer"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium",
                    active ? "text-primary" : "text-muted-foreground"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </header>

        <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
      </div>
    </RouteGuard>
  );
}
