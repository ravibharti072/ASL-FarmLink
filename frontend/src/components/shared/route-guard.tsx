"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";

import { useAuth } from "@/components/providers/auth-provider";
import { Skeleton } from "@/components/ui/skeleton";

interface RouteGuardProps {
  children: React.ReactNode;
  requiredPermissions?: string[];
  allowedCategories?: string[];
  loginPath?: string;
}

export function RouteGuard({
  children,
  requiredPermissions,
  allowedCategories,
  loginPath = "/login",
}: RouteGuardProps) {
  const { user, isLoading, hasPermission } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const mfaRequired = Boolean(
    user &&
      (user.mfa_enabled || user.is_mfa_enforced || user.roles.includes("super_admin")),
  );

  const isAuthorized = React.useMemo(() => {
    if (!user) return false;
    if (mfaRequired && !user.mfa_verified) return false;
    if (allowedCategories && !allowedCategories.includes(user.account_category)) {
      return false;
    }
    if (
      requiredPermissions &&
      requiredPermissions.length > 0 &&
      !requiredPermissions.every((p) => hasPermission(p))
    ) {
      return false;
    }
    return true;
  }, [user, mfaRequired, allowedCategories, requiredPermissions, hasPermission]);

  React.useEffect(() => {
    if (isLoading) return;

    if (!user) {
      const target = `${loginPath}?redirect=${encodeURIComponent(pathname)}`;
      router.replace(target);
      return;
    }

    if (mfaRequired && !user.mfa_verified) {
      if (user.mfa_enabled) {
        router.replace(`/mfa-verify?redirect=${encodeURIComponent(pathname)}`);
      } else {
        router.replace(`/mfa-setup?redirect=${encodeURIComponent(pathname)}`);
      }
      return;
    }

    if (!isAuthorized) {
      router.replace("/unauthorized");
    }
  }, [isLoading, user, mfaRequired, isAuthorized, loginPath, pathname, router]);

  if (isLoading || !user || !isAuthorized) {
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  return <>{children}</>;
}
