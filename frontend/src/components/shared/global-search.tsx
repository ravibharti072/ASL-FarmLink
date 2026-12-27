"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Search, Sprout } from "lucide-react";

import { sanitizeRedirectPath, useAuth } from "@/components/providers/auth-provider";
import { Input } from "@/components/ui/input";
import { searchService } from "@/services/farmers.service";

export function GlobalSearch() {
  const { isAuthenticated } = useAuth();
  const [query, setQuery] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const blurTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  const trimmed = query.trim();
  const searchQuery = useQuery({
    queryKey: ["global-search", trimmed],
    queryFn: () => searchService.globalSearch(trimmed),
    enabled: isAuthenticated && trimmed.length >= 2,
    staleTime: 10_000,
  });

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="relative hidden w-64 md:block">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        value={query}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimerRef.current = setTimeout(() => setOpen(false), 180);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        placeholder="Search farmers (name, ID, mobile)..."
        aria-label="Global search"
        className="h-8 pl-8 text-xs"
      />
      {open && trimmed.length >= 2 ? (
        <div className="absolute left-0 right-0 top-10 z-50 rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
          {searchQuery.isLoading ? (
            <p className="px-3 py-2 text-xs text-muted-foreground">Searching...</p>
          ) : searchQuery.data && searchQuery.data.length > 0 ? (
            searchQuery.data.map((hit) => (
              <Link
                key={hit.id}
                href={sanitizeRedirectPath(hit.href) ?? "/admin"}
                onClick={() => {
                  setOpen(false);
                  setQuery("");
                }}
                className="flex items-start gap-2 rounded-sm px-2.5 py-2 text-xs hover:bg-muted"
              >
                <Sprout className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{hit.title}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {hit.subtitle}
                  </p>
                </div>
              </Link>
            ))
          ) : (
            <p className="px-3 py-2 text-xs text-muted-foreground">No matching results.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
