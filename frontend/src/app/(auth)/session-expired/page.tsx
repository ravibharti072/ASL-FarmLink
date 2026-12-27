import Link from "next/link";
import { TimerOff } from "lucide-react";

import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/features/auth/auth-shell";

export default function SessionExpiredPage() {
  return (
    <AuthShell
      title="Session Expired"
      description="Your session has expired due to inactivity or security revocation."
      badge={<StatusBadge variant="warning">Session Ended</StatusBadge>}
    >
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent/15 text-accent">
          <TimerOff className="h-6 w-6" />
        </div>
        <p className="text-xs text-muted-foreground">
          Please sign in again to continue working on ASL FarmLink.
        </p>
        <Button asChild className="w-full">
          <Link href="/login">Sign In Again</Link>
        </Button>
      </div>
    </AuthShell>
  );
}
