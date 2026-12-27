"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2 } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { CustomerForm } from "@/features/customers/customer-form";
import { customersService } from "@/services/customers.service";

export default function EditCustomerPage() {
  const params = useParams<{ id: string }>();
  const customerId = params.id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const detailQuery = useQuery({
    queryKey: ["admin-customer-detail", customerId],
    queryFn: () => customersService.getDetail(customerId),
  });

  return (
    <RouteGuard requiredPermissions={["customers.update"]}>
      <AppShell>
        <PageHeader
          kicker="Catalog & Partners"
          icon={Building2}
          title="Edit Customer"
          badge={
            detailQuery.data ? (
              <StatusBadge variant="neutral" className="font-mono text-xs">
                {detailQuery.data.customer_code}
              </StatusBadge>
            ) : undefined
          }
          description={
            detailQuery.data
              ? detailQuery.data.business_name
              : "Loading customer..."
          }
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href={`/admin/customers/${customerId}`}>
                <ArrowLeft className="h-4 w-4" />
                Back to Customer
              </Link>
            </Button>
          }
        />

        {detailQuery.isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : detailQuery.isError ? (
          <ErrorState
            message={detailQuery.error.message}
            onRetry={() => void detailQuery.refetch()}
          />
        ) : detailQuery.data ? (
          <CustomerForm
            initialData={detailQuery.data}
            submitLabel="Update Customer"
            onCancel={() => router.push(`/admin/customers/${customerId}`)}
            onSubmit={async (payload) => {
              await customersService.update(customerId, payload);
              void queryClient.invalidateQueries({
                queryKey: ["admin-customer-detail", customerId],
              });
              void queryClient.invalidateQueries({ queryKey: ["admin-customers"] });
              void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
              notify({ title: "Customer updated", variant: "success" });
              router.push(`/admin/customers/${customerId}`);
            }}
          />
        ) : null}
      </AppShell>
    </RouteGuard>
  );
}
