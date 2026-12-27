"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, LogOut, ShoppingCart, Store, User } from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { AerostateLogo } from "@/components/shared/aerostate-logo";
import { RouteGuard } from "@/components/shared/route-guard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CustomerPortalShell({
  children,
  cartCount = 0,
}: {
  children: ReactNode;
  cartCount?: number;
}) {
  const pathname = usePathname();
  const { user, logout } = useAuth();

  const navItems = [
    { href: "/customer", label: "Catalogue", icon: Store },
    { href: "/customer/cart", label: `Cart (${cartCount})`, icon: ShoppingCart },
    { href: "/customer/orders", label: "My Orders", icon: ClipboardList },
    { href: "/customer/profile", label: "Profile", icon: User },
  ];

  return (
    <RouteGuard
      allowedCategories={["platform_admin", "customer"]}
      loginPath="/login/customer"
    >
      <div className="min-h-screen bg-background text-foreground">
        <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
            <Link href="/customer" className="flex items-center gap-2.5">
              <AerostateLogo size="sm" />
              <div>
                <div className="text-sm font-bold leading-tight">ASL FarmLink</div>
                <div className="text-[11px] text-muted-foreground">Customer Portal</div>
              </div>
            </Link>

            <nav className="hidden items-center gap-1 sm:flex">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/customer"
                    ? pathname === "/customer"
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
              <span className="hidden text-xs text-muted-foreground md:inline">
                {user?.full_name}
              </span>
              <Button variant="ghost" size="sm" onClick={() => void logout()}>
                <LogOut className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only sm:ml-1.5">Logout</span>
              </Button>
            </div>
          </div>

          <nav className="grid grid-cols-4 border-t bg-card sm:hidden">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/customer"
                  ? pathname === "/customer"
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

        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </div>
    </RouteGuard>
  );
}
