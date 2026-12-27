"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Package } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ProductForm } from "@/features/products/product-form";
import { productsService } from "@/services/products.service";

export default function AddProductPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { notify } = useToast();

  return (
    <RouteGuard requiredPermissions={["products.manage"]}>
      <AppShell>
        <PageHeader
          kicker="Catalog & Partners"
          icon={Package}
          title="Add Product"
          description="Add a standardized produce item to the centralized catalogue."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/products">
                <ArrowLeft className="h-4 w-4" />
                Back to Products
              </Link>
            </Button>
          }
        />

        <ProductForm
          submitLabel="Create Product"
          onCancel={() => router.push("/admin/products")}
          onSubmit={async (payload) => {
            const created = await productsService.create(payload);
            void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
            notify({
              title: "Product created",
              description: `${created.name} (${created.product_code})`,
              variant: "success",
            });
            router.push(`/admin/products/${created.id}`);
          }}
        />
      </AppShell>
    </RouteGuard>
  );
}
