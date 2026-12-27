"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, PackagePlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { ProductForm } from "@/features/products/product-form";
import { productsService } from "@/services/products.service";

interface AddProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ADD_PRODUCT_FORM_ID = "add-product-modal-form";

export function AddProductDialog({ open, onOpenChange }: AddProductDialogProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSubmitting) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent className="max-w-xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl">
        <DialogHeader className="border-b border-border px-6 py-4 pr-12">
          <DialogTitle className="text-[17px] font-extrabold text-foreground">
            Add Product
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Add produce items with English &amp; Hindi names, base unit, and optional conversions.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[68vh] overflow-y-auto px-6 py-4">
          {open ? (
            <ProductForm
              variant="modal"
              formId={ADD_PRODUCT_FORM_ID}
              submitLabel="Save Product"
              onSubmittingChange={setIsSubmitting}
              onSubmit={async (payload) => {
                const created = await productsService.create(payload);
                void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
                void queryClient.invalidateQueries({ queryKey: ["products-summary"] });
                void queryClient.invalidateQueries({ queryKey: ["admin-order-products"] });
                notify({
                  title: "Product added",
                  description: `${created.name} (${created.product_code})`,
                  variant: "success",
                });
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
          <Button type="submit" form={ADD_PRODUCT_FORM_ID} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <PackagePlus className="h-4 w-4" />
                Save Product
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
