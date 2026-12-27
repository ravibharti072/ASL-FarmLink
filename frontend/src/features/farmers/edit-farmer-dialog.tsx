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
import { FarmerForm } from "@/features/farmers/farmer-form";
import { farmersService } from "@/services/farmers.service";

interface EditFarmerDialogProps {
  farmerId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const EDIT_FARMER_FORM_ID = "edit-farmer-modal-form";

export function EditFarmerDialog({
  farmerId,
  open,
  onOpenChange,
}: EditFarmerDialogProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const detailQuery = useQuery({
    queryKey: ["admin-farmer-detail", farmerId],
    queryFn: () => farmersService.getDetail(farmerId!),
    enabled: Boolean(open && farmerId),
  });

  const farmer = detailQuery.data;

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
            {farmer ? `Edit Farmer — ${farmer.full_name}` : "Edit Farmer"}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {farmer
              ? `${farmer.farmer_code} · Update contact, pickup, and payment details.`
              : "Loading farmer details..."}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[70vh] overflow-y-auto px-6 py-4">
          {detailQuery.isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-48 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          ) : detailQuery.isError ? (
            <ErrorState
              message={detailQuery.error.message}
              onRetry={() => void detailQuery.refetch()}
            />
          ) : farmer ? (
            <FarmerForm
              key={farmer.id}
              initialData={farmer}
              variant="modal"
              formId={EDIT_FARMER_FORM_ID}
              submitLabel="Update Farmer"
              onSubmittingChange={setIsSubmitting}
              onSubmit={async (payload) => {
                await farmersService.update(farmer.id, payload);
                void queryClient.invalidateQueries({
                  queryKey: ["admin-farmer-detail", farmer.id],
                });
                void queryClient.invalidateQueries({ queryKey: ["admin-farmers"] });
                void queryClient.invalidateQueries({ queryKey: ["farmers-summary"] });
                notify({ title: "Farmer updated", variant: "success" });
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
            form={EDIT_FARMER_FORM_ID}
            disabled={isSubmitting || !farmer}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Update Farmer
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
