"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Sprout } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { FarmerForm } from "@/features/farmers/farmer-form";
import { farmersService } from "@/services/farmers.service";

export default function AddFarmerPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { notify } = useToast();

  return (
    <RouteGuard requiredPermissions={["farmers.create"]}>
      <AppShell>
        <PageHeader
          kicker="Catalog & Partners"
          icon={Sprout}
          title="Add Farmer"
          description="Register a farmer for direct procurement without requiring email or login credentials."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/farmers">
                <ArrowLeft className="h-4 w-4" />
                Back to Farmers
              </Link>
            </Button>
          }
        />

        <FarmerForm
          submitLabel="Register Farmer"
          onCancel={() => router.push("/admin/farmers")}
          onSubmit={async (payload) => {
            const created = await farmersService.create(payload);
            void queryClient.invalidateQueries({ queryKey: ["admin-farmers"] });
            void queryClient.invalidateQueries({ queryKey: ["farmers-summary"] });
            notify({
              title: "Farmer registered",
              description: `${created.full_name} (${created.farmer_code})`,
              variant: "success",
            });
            router.push(`/admin/farmers/${created.id}`);
          }}
        />
      </AppShell>
    </RouteGuard>
  );
}
