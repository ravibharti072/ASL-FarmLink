"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2 } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { CustomerForm } from "@/features/customers/customer-form";
import { customersService } from "@/services/customers.service";

export default function AddCustomerPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { notify } = useToast();

  return (
    <RouteGuard requiredPermissions={["customers.create"]}>
      <AppShell>
        <PageHeader
          kicker="Catalog & Partners"
          icon={Building2}
          title="Add Customer"
          description="Register a commercial buyer with delivery and payment preferences."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/customers">
                <ArrowLeft className="h-4 w-4" />
                Back to Customers
              </Link>
            </Button>
          }
        />

        <CustomerForm
          submitLabel="Register Customer"
          onCancel={() => router.push("/admin/customers")}
          onSubmit={async (payload) => {
            const created = await customersService.create(payload);
            void queryClient.invalidateQueries({ queryKey: ["admin-customers"] });
            void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
            notify({
              title: "Customer registered",
              description: `${created.business_name} (${created.customer_code})`,
              variant: "success",
            });
            router.push(`/admin/customers/${created.id}`);
          }}
        />
      </AppShell>
    </RouteGuard>
  );
}
