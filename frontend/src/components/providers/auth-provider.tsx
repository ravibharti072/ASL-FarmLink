"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiClientError } from "@/services/api-client";
import { authService } from "@/services/auth.service";
import type { AuthenticatedUser } from "@/types/auth";

export const authKeys = {
  me: ["auth", "me"] as const,
  sessions: ["auth", "sessions"] as const,
};

interface AuthContextValue {
  user: AuthenticatedUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  hasPermission: (code: string) => boolean;
  hasAnyPermission: (codes: string[]) => boolean;
  refetchMe: () => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function sanitizeRedirectPath(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  if (
    !rawPath.startsWith("/") ||
    rawPath.startsWith("//") ||
    rawPath.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(rawPath)
  ) {
    return null;
  }
  try {
    const parsed = new URL(rawPath, "https://example.invalid");
    if (parsed.origin !== "https://example.invalid") return null;
  } catch {
    return null;
  }
  return rawPath;
}

export function getPortalHomeForUser(user: AuthenticatedUser): string {
  switch (user.account_category) {
    case "platform_admin":
    case "internal_staff":
      return "/admin";
    case "customer":
      return "/customer";
    case "farmer":
      return "/farmer";
    case "driver":
      return "/driver";
    default:
      return "/login";
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: authKeys.me,
    queryFn: async () => {
      try {
        return await authService.me();
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          return null;
        }
        throw err;
      }
    },
    staleTime: 30_000,
    retry: false,
  });

  const user = meQuery.data ?? null;

  const hasPermission = React.useCallback(
    (code: string) => {
      if (!user) return false;
      if (user.roles.includes("super_admin")) return true;
      return user.permissions.includes(code);
    },
    [user],
  );

  const hasAnyPermission = React.useCallback(
    (codes: string[]) => codes.some((c) => hasPermission(c)),
    [hasPermission],
  );

  const refetchMe = React.useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: authKeys.me });
  }, [queryClient]);

  const logout = React.useCallback(async () => {
    try {
      await authService.logout();
    } catch (err) {
      if (!(err instanceof ApiClientError && err.status === 401)) {
        throw err;
      }
    } finally {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem("asl_farmlink_customer_cart_v1");
      }
      queryClient.clear();
      queryClient.setQueryData(authKeys.me, null);
    }
  }, [queryClient]);

  const logoutAll = React.useCallback(async () => {
    try {
      await authService.logoutAll();
    } catch (err) {
      if (!(err instanceof ApiClientError && err.status === 401)) {
        throw err;
      }
    } finally {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem("asl_farmlink_customer_cart_v1");
      }
      queryClient.clear();
      queryClient.setQueryData(authKeys.me, null);
    }
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading: meQuery.isLoading,
        isAuthenticated: Boolean(user),
        hasPermission,
        hasAnyPermission,
        refetchMe,
        logout,
        logoutAll,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
