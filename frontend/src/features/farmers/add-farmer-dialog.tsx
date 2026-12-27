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
import { FarmerForm } from "@/features/farmers/farmer-form";
import { farmersService } from "@/services/farmers.service";

interface AddFarmerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ADD_FARMER_FORM_ID = "add-farmer-modal-form";

export function AddFarmerDialog({ open, onOpenChange }: AddFarmerDialogProps) {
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
            Add Farmer
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Register a farmer for direct procurement without requiring email or login credentials.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[68vh] overflow-y-auto px-6 py-4">
          {open ? (
            <FarmerForm
              variant="modal"
              formId={ADD_FARMER_FORM_ID}
              submitLabel="Save Farmer"
              onSubmittingChange={setIsSubmitting}
              onSubmit={async (payload) => {
                const created = await farmersService.create(payload);
                void queryClient.invalidateQueries({ queryKey: ["admin-farmers"] });
                void queryClient.invalidateQueries({ queryKey: ["farmers-summary"] });
                notify({
                  title: "Farmer registered",
                  description: `${created.full_name} (${created.farmer_code})`,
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
          <Button type="submit" form={ADD_FARMER_FORM_ID} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                Save Farmer
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
