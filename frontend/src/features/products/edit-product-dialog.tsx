"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";

import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ProductForm } from "@/features/products/product-form";
import { productsService } from "@/services/products.service";

interface EditProductDialogProps {
  productId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const EDIT_PRODUCT_FORM_ID = "edit-product-modal-form";

export function EditProductDialog({
  productId,
  open,
  onOpenChange,
}: EditProductDialogProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const detailQuery = useQuery({
    queryKey: ["admin-product-detail", productId],
    queryFn: () => productsService.getDetail(productId!),
    enabled: Boolean(open && productId),
  });

  const product = detailQuery.data;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSubmitting) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent className="max-w-2xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl">
        <DialogHeader className="border-b border-border px-6 py-4 pr-12">
          <DialogTitle className="text-[17px] font-extrabold text-foreground">
            {product ? `Edit Product — ${product.name}` : "Edit Product"}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {product
              ? `${product.product_code} · Update catalogue details and unit conversions.`
              : "Loading product details..."}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[70vh] overflow-y-auto px-6 py-4">
          {detailQuery.isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-52 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          ) : detailQuery.isError ? (
            <ErrorState
              message={detailQuery.error.message}
              onRetry={() => void detailQuery.refetch()}
            />
          ) : product ? (
            <ProductForm
              key={product.id}
              initialData={product}
              variant="modal"
              formId={EDIT_PRODUCT_FORM_ID}
              submitLabel="Update Product"
              onSubmittingChange={setIsSubmitting}
              onSubmit={async (payload) => {
                await productsService.update(product.id, payload);
                void queryClient.invalidateQueries({
                  queryKey: ["admin-product-detail", product.id],
                });
                void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
                void queryClient.invalidateQueries({ queryKey: ["products-summary"] });
                void queryClient.invalidateQueries({ queryKey: ["admin-order-products"] });
                notify({ title: "Product updated", variant: "success" });
                onOpenChange(false);
              }}
            />
          ) : null}
        </div>

        <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={EDIT_PRODUCT_FORM_ID}
            disabled={isSubmitting || !product}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Update Product
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
