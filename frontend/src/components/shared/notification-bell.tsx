"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";

import { sanitizeRedirectPath, useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatBusinessDateTime } from "@/lib/utils";
import { systemService } from "@/services/system.service";

export function NotificationBell() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["notifications"],
    queryFn: systemService.listNotifications,
    enabled: isAuthenticated,
    refetchInterval: 60_000,
  });

  const markReadMut = useMutation({
    mutationFn: systemService.markNotificationRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllMut = useMutation({
    mutationFn: systemService.markAllNotificationsRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const unread = query.data?.unread_count ?? 0;
  const items = query.data?.items ?? [];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Notifications"
          className="relative"
        >
          <Bell className="h-4 w-4 text-muted-foreground" />
          {unread > 0 ? (
            <span className="absolute right-1 top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between px-2 py-1.5">
          <DropdownMenuLabel className="p-0">
            Notifications {unread > 0 ? `(${unread} unread)` : ""}
          </DropdownMenuLabel>
          {unread > 0 ? (
            <button
              type="button"
              onClick={() => markAllMut.mutate()}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
            >
              <CheckCheck className="h-3 w-3" />
              Mark all read
            </button>
          ) : null}
        </div>
        <DropdownMenuSeparator />

        {!isAuthenticated ? (
          <div className="px-3 py-4 text-center text-xs text-muted-foreground">
            Sign in to view operational notifications.
          </div>
        ) : items.length === 0 ? (
          <div className="px-3 py-4 text-center text-xs text-muted-foreground">
            No notifications yet.
          </div>
        ) : (
          <div className="max-h-80 divide-y overflow-y-auto">
            {items.map((n) => (
              <div
                key={n.id}
                className={`px-3 py-2.5 text-xs ${
                  n.is_read ? "opacity-75" : "bg-primary/5"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-foreground">{n.title}</p>
                  {!n.is_read ? (
                    <button
                      type="button"
                      onClick={() => markReadMut.mutate(n.id)}
                      className="shrink-0 text-[10px] font-medium text-primary hover:underline"
                    >
                      Mark read
                    </button>
                  ) : null}
                </div>
                <p className="mt-0.5 text-muted-foreground">{n.message}</p>
                <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>{formatBusinessDateTime(n.created_at)}</span>
                  {n.link_href && sanitizeRedirectPath(n.link_href) ? (
                    <Link
                      href={sanitizeRedirectPath(n.link_href)!}
                      onClick={() => {
                        if (!n.is_read) markReadMut.mutate(n.id);
                      }}
                      className="font-medium text-primary hover:underline"
                    >
                      View
                    </Link>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
