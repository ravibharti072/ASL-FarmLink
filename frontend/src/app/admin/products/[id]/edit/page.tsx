"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Package } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ProductForm } from "@/features/products/product-form";
import { productsService } from "@/services/products.service";

export default function EditProductPage() {
  const params = useParams<{ id: string }>();
  const productId = params.id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const detailQuery = useQuery({
    queryKey: ["admin-product-detail", productId],
    queryFn: () => productsService.getDetail(productId),
  });

  const product = detailQuery.data;

  return (
    <RouteGuard
      requiredPermissions={["products.manage"]}
      allowedCategories={["platform_admin", "internal_staff"]}
    >
      <AppShell>
        <div className="space-y-6">
          <PageHeader
            title="Edit Product"
            icon={Package}
            badge={
              product ? (
                <StatusBadge variant={product.status === "active" ? "success" : "destructive"}>
                  {product.status}
                </StatusBadge>
              ) : undefined
            }
            description={
              product
                ? `${product.name} (${product.hindi_name}) • ${product.product_code}`
                : "Loading product..."
            }
            actions={
              <Button asChild variant="outline">
                <Link href={`/admin/products/${productId}`}>
                  <ArrowLeft className="h-4 w-4" />
                  Back to Product
                </Link>
              </Button>
            }
          />

          {detailQuery.isLoading ? (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-6">
                <Skeleton className="h-80 w-full rounded-2xl" />
                <Skeleton className="h-40 w-full rounded-2xl" />
              </div>
              <div className="space-y-4">
                <Skeleton className="h-36 w-full rounded-2xl" />
                <Skeleton className="h-48 w-full rounded-2xl" />
              </div>
            </div>
          ) : detailQuery.isError ? (
            <ErrorState
              message={detailQuery.error.message}
              onRetry={() => void detailQuery.refetch()}
            />
          ) : product ? (
            <ProductForm
              initialData={product}
              submitLabel="Update Product"
              onCancel={() => router.push(`/admin/products/${productId}`)}
              onSubmit={async (payload) => {
                await productsService.update(productId, payload);
                void queryClient.invalidateQueries({
                  queryKey: ["admin-product-detail", productId],
                });
                void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
                void queryClient.invalidateQueries({ queryKey: ["products-summary"] });
                notify({ title: "Product updated", variant: "success" });
                router.push(`/admin/products/${productId}`);
              }}
            />
          ) : null}
        </div>
      </AppShell>
    </RouteGuard>
  );
}
