"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Sprout } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { FarmerForm } from "@/features/farmers/farmer-form";
import { farmersService } from "@/services/farmers.service";

export default function EditFarmerPage() {
  const params = useParams<{ id: string }>();
  const farmerId = params.id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const detailQuery = useQuery({
    queryKey: ["admin-farmer-detail", farmerId],
    queryFn: () => farmersService.getDetail(farmerId),
  });

  return (
    <RouteGuard requiredPermissions={["farmers.update"]}>
      <AppShell>
        <PageHeader
          kicker="Catalog & Partners"
          icon={Sprout}
          title="Edit Farmer"
          badge={
            detailQuery.data ? (
              <StatusBadge variant="neutral" className="tabular-nums text-xs">
                {detailQuery.data.farmer_code}
              </StatusBadge>
            ) : undefined
          }
          description={
            detailQuery.data
              ? detailQuery.data.full_name
              : "Loading farmer..."
          }
          actions={
            <Button asChild variant="outline">
              <Link href={`/admin/farmers/${farmerId}`}>
                <ArrowLeft className="h-4 w-4" />
                Back to Farmer
              </Link>
            </Button>
          }
        />

        {detailQuery.isLoading ? (
          <div className="space-y-6">
            <Skeleton className="h-80 w-full rounded-2xl" />
            <Skeleton className="h-56 w-full rounded-2xl" />
          </div>
        ) : detailQuery.isError ? (
          <ErrorState
            message={detailQuery.error.message}
            onRetry={() => void detailQuery.refetch()}
          />
        ) : detailQuery.data ? (
          <FarmerForm
            initialData={detailQuery.data}
            submitLabel="Update Farmer"
            onCancel={() => router.push(`/admin/farmers/${farmerId}`)}
            onSubmit={async (payload) => {
              await farmersService.update(farmerId, payload);
              void queryClient.invalidateQueries({
                queryKey: ["admin-farmer-detail", farmerId],
              });
              void queryClient.invalidateQueries({ queryKey: ["admin-farmers"] });
              void queryClient.invalidateQueries({ queryKey: ["farmers-summary"] });
              notify({ title: "Farmer updated", variant: "success" });
              router.push(`/admin/farmers/${farmerId}`);
            }}
          />
        ) : null}
      </AppShell>
    </RouteGuard>
  );
}
