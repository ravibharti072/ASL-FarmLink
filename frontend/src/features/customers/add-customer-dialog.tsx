"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, UserPlus } from "lucide-react";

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
import { CustomerForm } from "@/features/customers/customer-form";
import { customersService } from "@/services/customers.service";

interface AddCustomerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ADD_CUSTOMER_FORM_ID = "add-customer-modal-form";

export function AddCustomerDialog({ open, onOpenChange }: AddCustomerDialogProps) {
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
            Add Customer
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Register a commercial buyer with delivery and payment preferences.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[68vh] overflow-y-auto px-6 py-4">
          {open ? (
            <CustomerForm
              variant="modal"
              formId={ADD_CUSTOMER_FORM_ID}
              submitLabel="Save Customer"
              onSubmittingChange={setIsSubmitting}
              onSubmit={async (payload) => {
                const created = await customersService.create(payload);
                void queryClient.invalidateQueries({ queryKey: ["admin-customers"] });
                void queryClient.invalidateQueries({ queryKey: ["customers-summary"] });
                void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
                notify({
                  title: "Customer registered",
                  description: `${created.business_name} (${created.customer_code})`,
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
          <Button type="submit" form={ADD_CUSTOMER_FORM_ID} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                Save Customer
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
