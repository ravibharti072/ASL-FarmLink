import Link from "next/link";
import { ShieldOff } from "lucide-react";

import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/features/auth/auth-shell";

export default function UnauthorizedPage() {
  return (
    <AuthShell
      title="Access Denied"
      description="You do not have the required permissions or access scope for this page."
      badge={<StatusBadge variant="destructive">403 Forbidden</StatusBadge>}
    >
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/15 text-destructive">
          <ShieldOff className="h-6 w-6" />
        </div>
        <p className="text-xs text-muted-foreground">
          If you believe you require access to this resource, request role assignment from
          an authorized administrator.
        </p>
        <div className="flex gap-2">
          <Button asChild variant="outline" className="flex-1">
            <Link href="/">Overview</Link>
          </Button>
          <Button asChild className="flex-1">
            <Link href="/login">Switch Account</Link>
          </Button>
        </div>
      </div>
    </AuthShell>
  );
}
