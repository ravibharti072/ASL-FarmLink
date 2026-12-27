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
import { CustomerForm } from "@/features/customers/customer-form";
import { customersService } from "@/services/customers.service";

interface EditCustomerDialogProps {
  customerId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const EDIT_CUSTOMER_FORM_ID = "edit-customer-modal-form";

export function EditCustomerDialog({
  customerId,
  open,
  onOpenChange,
}: EditCustomerDialogProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const detailQuery = useQuery({
    queryKey: ["admin-customer-detail", customerId],
    queryFn: () => customersService.getDetail(customerId!),
    enabled: Boolean(open && customerId),
  });

  const customer = detailQuery.data;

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
            {customer ? `Edit Customer — ${customer.business_name}` : "Edit Customer"}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {customer
              ? `${customer.customer_code} · Update business, delivery, and payment details.`
              : "Loading customer details..."}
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
          ) : customer ? (
            <CustomerForm
              key={customer.id}
              initialData={customer}
              variant="modal"
              formId={EDIT_CUSTOMER_FORM_ID}
              submitLabel="Update Customer"
              onSubmittingChange={setIsSubmitting}
              onSubmit={async (payload) => {
                await customersService.update(customer.id, payload);
                void queryClient.invalidateQueries({
                  queryKey: ["admin-customer-detail", customer.id],
                });
                void queryClient.invalidateQueries({ queryKey: ["admin-customers"] });
                void queryClient.invalidateQueries({ queryKey: ["customers-summary"] });
                void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
                notify({ title: "Customer updated", variant: "success" });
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
            form={EDIT_CUSTOMER_FORM_ID}
            disabled={isSubmitting || !customer}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Update Customer
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
