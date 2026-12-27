import Link from "next/link";
import { Clock } from "lucide-react";

import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/features/auth/auth-shell";

export default function PendingApprovalPage() {
  return (
    <AuthShell
      title="Pending Administrative Approval"
      description="Your account has been registered and is awaiting verification by ASL FarmLink operations."
      badge={<StatusBadge variant="warning">Pending Approval</StatusBadge>}
    >
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent/15 text-accent">
          <Clock className="h-6 w-6" />
        </div>
        <p className="text-xs text-muted-foreground">
          Operational access is granted only after internal approval. Please contact your
          relationship manager if you need expedited onboarding.
        </p>
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">Return to Sign In</Link>
        </Button>
      </div>
    </AuthShell>
  );
}
