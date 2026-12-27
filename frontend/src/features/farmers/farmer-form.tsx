"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Landmark, Loader2, Save, Sprout } from "lucide-react";
import { Controller, useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { farmerFormSchema, type FarmerFormValues } from "@/schemas/farmer";
import type { FarmerPayload } from "@/services/farmers.service";
import type { FarmerDetail } from "@/types/farmer";

interface FarmerFormProps {
  initialData?: FarmerDetail;
  onSubmit: (payload: FarmerPayload) => Promise<void>;
  submitLabel: string;
  variant?: "page" | "modal";
  formId?: string;
  onCancel?: () => void;
  cancelLabel?: string;
  onSubmittingChange?: (isSubmitting: boolean) => void;
}

export function FarmerForm({
  initialData,
  onSubmit,
  submitLabel,
  variant = "page",
  formId,
  onCancel,
  cancelLabel = "Cancel",
  onSubmittingChange,
}: FarmerFormProps) {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [showPayment, setShowPayment] = React.useState<boolean>(
    Boolean(
      variant === "page" ||
        initialData?.payment_detail?.preferred_payment_method ||
        initialData?.payment_detail?.account_holder_name ||
        initialData?.payment_detail?.bank_account_number_masked ||
        initialData?.payment_detail?.upi_id,
    ),
  );

  const form = useForm<FarmerFormValues>({
    resolver: zodResolver(farmerFormSchema),
    defaultValues: {
      full_name: initialData?.full_name ?? "",
      mobile_number: initialData?.mobile_number ?? "",
      alternate_mobile_number: initialData?.alternate_mobile_number ?? "",
      village: initialData?.village ?? "",
      district: initialData?.district ?? "",
      pickup_address: initialData?.pickup_address ?? "",
      preferred_communication: initialData?.preferred_communication ?? "whatsapp",
      preferred_language: initialData?.preferred_language ?? "hi",
      status: initialData?.status ?? "active",
      notes: initialData?.notes ?? "",
      account_holder_name: initialData?.payment_detail?.account_holder_name ?? "",
      bank_account_number: initialData?.payment_detail?.bank_account_number ?? "",
      ifsc_code: initialData?.payment_detail?.ifsc_code ?? "",
      upi_id: initialData?.payment_detail?.upi_id ?? "",
      preferred_payment_method:
        initialData?.payment_detail?.preferred_payment_method ?? "",
    },
  });

  React.useEffect(() => {
    onSubmittingChange?.(form.formState.isSubmitting);
  }, [form.formState.isSubmitting, onSubmittingChange]);

  const handleFormSubmit = async (values: FarmerFormValues) => {
    setServerError(null);
    const hasPaymentInput = Boolean(
      values.account_holder_name ||
        values.bank_account_number ||
        values.ifsc_code ||
        values.upi_id ||
        values.preferred_payment_method,
    );

    const payload: FarmerPayload = {
      full_name: values.full_name,
      mobile_number: values.mobile_number,
      alternate_mobile_number: values.alternate_mobile_number || null,
      village: values.village,
      district: values.district,
      pickup_address: values.pickup_address,
      preferred_communication: values.preferred_communication,
      preferred_language: values.preferred_language,
      status: values.status,
      notes: values.notes || null,
      payment_detail: hasPaymentInput
        ? {
            account_holder_name: values.account_holder_name || null,
            bank_account_number: values.bank_account_number || null,
            ifsc_code: values.ifsc_code || null,
            upi_id: values.upi_id || null,
            preferred_payment_method: values.preferred_payment_method || null,
          }
        : undefined,
    };

    try {
      await onSubmit(payload);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to save farmer.");
    }
  };

  const isModal = variant === "modal";
  const labelClass = isModal
    ? "text-xs font-semibold text-foreground/80"
    : "block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";

  const basicFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <label htmlFor="full_name" className={labelClass}>
          Farmer Name *
        </label>
        <Input id="full_name" placeholder="Ramesh Patel" {...form.register("full_name")} />
        {form.formState.errors.full_name ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.full_name.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="mobile_number" className={labelClass}>
          Mobile Number *
        </label>
        <Input
          id="mobile_number"
          placeholder="+919876543210"
          {...form.register("mobile_number")}
        />
        {form.formState.errors.mobile_number ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.mobile_number.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="alternate_mobile_number" className={labelClass}>
          Alternate Mobile Number
        </label>
        <Input
          id="alternate_mobile_number"
          placeholder="Optional"
          {...form.register("alternate_mobile_number")}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="village" className={labelClass}>
          Village *
        </label>
        <Input id="village" placeholder="Sonpur" {...form.register("village")} />
        {form.formState.errors.village ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.village.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="district" className={labelClass}>
          District *
        </label>
        <Input id="district" placeholder="Nashik" {...form.register("district")} />
        {form.formState.errors.district ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.district.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="status" className={labelClass}>
          Status *
        </label>
        <Controller
          control={form.control}
          name="status"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="status">
                <SelectValue placeholder="Select status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <label htmlFor="pickup_address" className={labelClass}>
          Pickup Address *
        </label>
        <Input
          id="pickup_address"
          placeholder="Near Main Mandi Road, Village Sonpur"
          {...form.register("pickup_address")}
        />
        {form.formState.errors.pickup_address ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.pickup_address.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="preferred_communication" className={labelClass}>
          Preferred Communication *
        </label>
        <Controller
          control={form.control}
          name="preferred_communication"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="preferred_communication">
                <SelectValue placeholder="Select communication method" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="phone_call">Phone Call</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="preferred_language" className={labelClass}>
          Preferred Language *
        </label>
        <Controller
          control={form.control}
          name="preferred_language"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="preferred_language">
                <SelectValue placeholder="Select language" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="hi">Hindi</SelectItem>
                <SelectItem value="en">English</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <label htmlFor="notes" className={labelClass}>
          Notes
        </label>
        <Input
          id="notes"
          placeholder="Optional operational notes"
          {...form.register("notes")}
        />
      </div>
    </div>
  );

  const paymentFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <label htmlFor="preferred_payment_method" className={labelClass}>
          Preferred Payment Method
        </label>
        <Controller
          control={form.control}
          name="preferred_payment_method"
          render={({ field }) => (
            <Select
              value={field.value || "__none__"}
              onValueChange={(v) => field.onChange(v === "__none__" ? "" : v)}
            >
              <SelectTrigger id="preferred_payment_method">
                <SelectValue placeholder="Select method (optional)" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Not specified</SelectItem>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="upi">UPI</SelectItem>
                <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="account_holder_name" className={labelClass}>
          Account Holder Name
        </label>
        <Input id="account_holder_name" {...form.register("account_holder_name")} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="bank_account_number" className={labelClass}>
          Bank Account Number
        </label>
        <Input
          id="bank_account_number"
          placeholder={
            initialData?.payment_detail?.bank_account_number_masked
              ? `Current: ${initialData.payment_detail.bank_account_number_masked}`
              : "Enter account number"
          }
          {...form.register("bank_account_number")}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="ifsc_code" className={labelClass}>
          IFSC Code
        </label>
        <Input id="ifsc_code" placeholder="SBIN0001234" {...form.register("ifsc_code")} />
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <label htmlFor="upi_id" className={labelClass}>
          UPI ID
        </label>
        <Input id="upi_id" placeholder="farmer@upi" {...form.register("upi_id")} />
      </div>
    </div>
  );

  return (
    <form
      id={formId}
      onSubmit={form.handleSubmit(handleFormSubmit)}
      className={isModal ? "space-y-4" : "space-y-6"}
      noValidate
    >
      {serverError ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {serverError}
        </div>
      ) : null}

      {isModal ? (
        <>
          {basicFields}

          <div className="rounded-xl border border-border bg-muted/20 p-3.5">
            <button
              type="button"
              onClick={() => setShowPayment((prev) => !prev)}
              className="flex w-full items-center justify-between text-left"
            >
              <div>
                <p className="text-xs font-bold text-foreground">Payment Details (Optional)</p>
                <p className="text-[11px] text-muted-foreground">
                  Restricted banking information protected by RBAC permissions.
                </p>
              </div>
              <span className="text-xs font-semibold text-primary">
                {showPayment ? "Hide" : "Add"}
              </span>
            </button>
            {showPayment ? <div className="mt-3 border-t border-border pt-3">{paymentFields}</div> : null}
          </div>
        </>
      ) : (
        <>
          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <CardHeader className="border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Sprout className="h-4 w-4" />
                </span>
                <div>
                  <CardTitle className="text-[15px] font-bold text-foreground">
                    Basic Farmer Details
                  </CardTitle>
                  <CardDescription className="mt-0.5 text-xs">
                    No email address or login account is required for registration.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-5">{basicFields}</CardContent>
          </Card>

          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <CardHeader className="border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Landmark className="h-4 w-4" />
                </span>
                <div>
                  <CardTitle className="text-[15px] font-bold text-foreground">
                    Payment Details (Optional)
                  </CardTitle>
                  <CardDescription className="mt-0.5 text-xs">
                    Restricted banking information protected by RBAC permissions.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-5">{paymentFields}</CardContent>
          </Card>
        </>
      )}

      {!formId ? (
        <div
          className={
            isModal
              ? "flex justify-end gap-2.5"
              : "flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)]"
          }
        >
          {!isModal ? (
            <p className="text-xs text-muted-foreground">
              Fields marked with <span className="font-semibold text-foreground">*</span> are required.
            </p>
          ) : null}
          <div className="flex items-center gap-2.5">
            {onCancel ? (
              <Button
                type="button"
                variant="outline"
                disabled={form.formState.isSubmitting}
                onClick={onCancel}
              >
                {cancelLabel}
              </Button>
            ) : null}
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  {submitLabel}
                </>
              )}
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}
