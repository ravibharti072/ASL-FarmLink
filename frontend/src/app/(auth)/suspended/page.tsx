import Link from "next/link";
import { Ban } from "lucide-react";

import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/features/auth/auth-shell";

export default function SuspendedPage() {
  return (
    <AuthShell
      title="Account Suspended"
      description="Access to your ASL FarmLink account has been temporarily suspended."
      badge={<StatusBadge variant="destructive">Suspended</StatusBadge>}
    >
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/15 text-destructive">
          <Ban className="h-6 w-6" />
        </div>
        <p className="text-xs text-muted-foreground">
          All active sessions have been revoked. Please contact a Super Admin or
          Operations Administrator for assistance.
        </p>
        <Button asChild variant="outline" className="w-full">
          <Link href="/">Platform Overview</Link>
        </Button>
      </div>
    </AuthShell>
  );
}
