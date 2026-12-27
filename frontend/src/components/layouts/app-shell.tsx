"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Search,
  X,
} from "lucide-react";

import { AerostateLogo } from "@/components/shared/aerostate-logo";
import { useAuth } from "@/components/providers/auth-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ADMIN_NAVIGATION } from "@/config/navigation";
import { cn } from "@/lib/utils";

const SIDEBAR_COLLAPSED_KEY = "asl-sidebar-collapsed";
const SIDEBAR_GROUPS_KEY = "asl-sidebar-groups";

// In-memory cache prevents a flash when AppShell remounts across client navigations.
let persistedCollapsed: boolean | null = null;
let persistedGroups: Record<string, boolean> | null = null;
let persistedSidebarScrollTop = 0;

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

function readStoredCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

function readStoredGroups(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SIDEBAR_GROUPS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, hasPermission, logout } = useAuth();
  const [collapsed, setCollapsed] = React.useState<boolean>(() => persistedCollapsed ?? false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [collapsedGroups, setCollapsedGroups] = React.useState<Record<string, boolean>>(
    () => persistedGroups ?? {},
  );
  const [navSearch, setNavSearch] = React.useState("");
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const desktopNavRef = React.useRef<HTMLElement | null>(null);

  useIsomorphicLayoutEffect(() => {
    if (desktopNavRef.current && persistedSidebarScrollTop > 0) {
      desktopNavRef.current.scrollTop = persistedSidebarScrollTop;
    }
  }, [pathname, collapsed, collapsedGroups]);

  React.useEffect(() => {
    if (persistedCollapsed === null) {
      const stored = readStoredCollapsed();
      persistedCollapsed = stored;
      setCollapsed(stored);
    }
    if (persistedGroups === null) {
      const storedGroups = readStoredGroups();
      persistedGroups = storedGroups;
      setCollapsedGroups(storedGroups);
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      persistedCollapsed = next;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // Ignore storage errors (private mode / quota)
      }
      return next;
    });
  };

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleGroup = (label: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [label]: !prev[label] };
      persistedGroups = next;
      try {
        window.localStorage.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const visibleGroups = React.useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    return ADMIN_NAVIGATION.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.enabled === false) {
          return false;
        }
        const allowed = item.requiredPermission
          ? isAuthenticated && hasPermission(item.requiredPermission)
          : item.allowedCategories
            ? isAuthenticated &&
              user !== null &&
              item.allowedCategories.includes(user.account_category)
            : true;
        if (!allowed) return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          group.label.toLowerCase().includes(q)
        );
      }),
    })).filter((g) => g.items.length > 0);
  }, [isAuthenticated, user, hasPermission, navSearch]);

  const activeHref = React.useMemo(() => {
    const allHrefs = visibleGroups.flatMap((g) => g.items.map((item) => item.href));
    if (allHrefs.includes(pathname)) return pathname;
    const prefixMatches = allHrefs
      .filter((href) => href !== "/" && href !== "/admin" && pathname.startsWith(`${href}/`))
      .sort((a, b) => b.length - a.length);
    return prefixMatches[0] ?? null;
  }, [visibleGroups, pathname]);

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  const renderNavContent = (isCollapsed: boolean, isDesktop = false) => (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "flex items-center",
          isCollapsed
            ? "flex-col justify-center gap-2 px-2 py-3"
            : "h-16 justify-between gap-2 px-4",
        )}
      >
        <Link
          href="/"
          title={isCollapsed ? "ASL FarmLink" : undefined}
          className={cn(
            "group flex items-center overflow-hidden",
            isCollapsed ? "shrink-0 justify-center" : "min-w-0 gap-3",
          )}
        >
          <AerostateLogo size="md" />
          {!isCollapsed ? (
            <div className="flex min-w-0 flex-col">
              <span className="whitespace-nowrap text-[15px] font-extrabold leading-none tracking-tight text-sidebar-accent-foreground">
                ASL FarmLink
              </span>
              <span className="mt-1 whitespace-nowrap text-[11px] font-medium leading-none text-sidebar-foreground">
                Aerostate Lab
              </span>
            </div>
          ) : null}
        </Link>
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleCollapsed}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "hidden shrink-0 text-sidebar-foreground hover:bg-white/5 hover:text-sidebar-accent-foreground lg:inline-flex",
            isCollapsed ? "h-7 w-7 rounded-md" : "h-8 w-8",
          )}
        >
          {isCollapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </Button>
      </div>

      <div className="px-4">
        <div className="aerostate-divider" />
      </div>

      {!isCollapsed ? (
        <div className="px-4 py-2">
          <div className="flex items-center gap-2 rounded-lg border border-sidebar-border bg-white/[0.04] px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-sidebar-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              placeholder="Search pages..."
              aria-label="Search navigation pages"
              className="w-full bg-transparent text-xs text-sidebar-accent-foreground placeholder:text-sidebar-foreground/70 focus:outline-none"
            />
            {navSearch ? (
              <button
                type="button"
                onClick={() => setNavSearch("")}
                aria-label="Clear search"
                className="text-sidebar-foreground hover:text-sidebar-accent-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            ) : (
              <kbd className="shrink-0 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold text-sidebar-foreground">
                Ctrl+K
              </kbd>
            )}
          </div>
        </div>
      ) : null}

      <div className="px-4">
        <div className="aerostate-divider" />
      </div>

      <nav
        ref={isDesktop ? desktopNavRef : undefined}
        onScroll={
          isDesktop
            ? (e) => {
                persistedSidebarScrollTop = e.currentTarget.scrollTop;
              }
            : undefined
        }
        className={cn(
          "sidebar-scroll flex-1 overflow-y-auto py-3",
          isCollapsed ? "space-y-1.5 px-2" : "space-y-3.5 px-3",
        )}
      >
        {visibleGroups.map((group) => {
          const isGroupCollapsed = !isCollapsed && Boolean(collapsedGroups[group.label]);
          return (
            <div key={group.label} className={isCollapsed ? "space-y-1.5" : "space-y-1"}>
              {!isCollapsed ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.label)}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-sidebar-foreground/80 transition-colors hover:text-sidebar-accent-foreground"
                >
                  <span>{group.label}</span>
                  {isGroupCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5 opacity-70" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                  )}
                </button>
              ) : null}
              {!isGroupCollapsed || isCollapsed
                ? group.items.map((item) => {
                    const isActive = item.href === activeHref;
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        title={isCollapsed ? item.title : undefined}
                        aria-label={isCollapsed ? item.title : undefined}
                        className={cn(
                          "flex items-center rounded-lg text-[13.5px] font-medium transition-all",
                          isCollapsed
                            ? "mx-auto h-10 w-10 justify-center px-0"
                            : "justify-between px-3 py-2",
                          isActive
                            ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground shadow-[0_2px_8px_rgba(45,86,150,0.4)]"
                            : "text-sidebar-foreground hover:bg-white/5 hover:text-sidebar-accent-foreground",
                        )}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" />
                          {!isCollapsed ? <span>{item.title}</span> : null}
                        </span>
                        {!isCollapsed && item.badge ? (
                          <StatusBadge variant="neutral" className="text-[10px]">
                            {item.badge}
                          </StatusBadge>
                        ) : null}
                      </Link>
                    );
                  })
                : null}
            </div>
          );
        })}
      </nav>

      {isCollapsed ? (
        <div className="bg-black/25">
          <div className="aerostate-divider" />
          <div className="flex flex-col items-center gap-2 px-2 py-3">
            <div
              title={isAuthenticated && user ? user.full_name : "Super Admin"}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-secondary to-primary text-xs font-bold text-primary-foreground"
            >
              {isAuthenticated && user ? user.full_name.slice(0, 2).toUpperCase() : "SA"}
            </div>
            {isAuthenticated ? (
              <Button
                variant="ghost"
                size="icon"
                onClick={handleLogout}
                aria-label="Sign out"
                title="Sign out"
                className="h-8 w-8 shrink-0 text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-accent-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="bg-black/25">
          <div className="aerostate-divider" />
          <div className="flex items-center gap-2.5 px-4 py-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-secondary to-primary text-xs font-bold text-primary-foreground">
              {isAuthenticated && user ? user.full_name.slice(0, 2).toUpperCase() : "SA"}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-sidebar-accent-foreground">
                {isAuthenticated && user ? user.full_name : "Super Admin"}
              </p>
              <p className="truncate text-[10.5px] text-sidebar-foreground">
                {isAuthenticated && user
                  ? user.account_category === "platform_admin"
                    ? "Super Admin"
                    : user.account_category === "customer"
                      ? "Customer"
                      : user.account_category === "farmer"
                        ? "Farmer"
                        : "Admin"
                  : "Aerostate Lab"}
              </p>
            </div>
            {isAuthenticated ? (
              <Button
                variant="ghost"
                size="icon"
                onClick={handleLogout}
                aria-label="Sign out"
                title="Sign out"
                className="h-8 w-8 shrink-0 text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-accent-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-all duration-200 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-hidden",
          collapsed ? "w-16" : "w-64",
        )}
      >
        {renderNavContent(collapsed, true)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="absolute right-2 top-4 h-8 w-8 text-sidebar-foreground hover:bg-white/5 hover:text-sidebar-accent-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
            {renderNavContent(false)}
          </aside>
        </div>
      ) : null}

      {/* Main Content Area (ASL-Eats edge-to-edge light workspace, mobile bar only) */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b bg-card px-4 lg:hidden">
          <div className="flex items-center gap-2.5">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <AerostateLogo size="sm" />
            <span className="text-sm font-bold text-foreground">ASL FarmLink</span>
          </div>
          {isAuthenticated && user ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="gap-1.5 text-xs text-muted-foreground hover:text-destructive"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          ) : null}
        </header>

        <main className="flex-1 overflow-y-auto px-5 py-6 sm:px-6">
          <div className="w-full space-y-5">{children}</div>
        </main>
      </div>
    </div>
  );
}
