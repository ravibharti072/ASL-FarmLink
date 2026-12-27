import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Construction } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface PortalPlaceholderProps {
  title: string;
  description: string;
  phaseLabel?: string;
}

export function PortalPlaceholder({
  title,
  description,
  phaseLabel = "Planned Module",
}: PortalPlaceholderProps) {
  return (
    <AppShell>
      <PageHeader
        title={title}
        description={description}
        badge={<StatusBadge variant="warning">{phaseLabel}</StatusBadge>}
      />
      <EmptyState
        icon={<Construction className="h-5 w-5" />}
        title={`${title} is not yet enabled`}
        description="This module is currently unavailable for your account. Contact your administrator if you need access."
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/admin">
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Link>
          </Button>
        }
      />
    </AppShell>
  );
}
