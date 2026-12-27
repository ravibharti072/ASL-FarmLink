"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Building2, Loader2, Save, Truck } from "lucide-react";
import { Controller, useForm } from "react-hook-form";

import { DashboardCard } from "@/components/shared/dashboard-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { customerFormSchema, type CustomerFormValues } from "@/schemas/customer";
import { customersService, type CustomerPayload } from "@/services/customers.service";
import type { CustomerDetail, DuplicateCustomerMatch } from "@/types/customer";

interface CustomerFormProps {
  initialData?: CustomerDetail;
  onSubmit: (payload: CustomerPayload) => Promise<void>;
  submitLabel: string;
  variant?: "page" | "modal";
  formId?: string;
  onCancel?: () => void;
  cancelLabel?: string;
  onSubmittingChange?: (isSubmitting: boolean) => void;
}

export function CustomerForm({
  initialData,
  onSubmit,
  submitLabel,
  variant = "page",
  formId,
  onCancel,
  cancelLabel = "Cancel",
  onSubmittingChange,
}: CustomerFormProps) {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [duplicates, setDuplicates] = React.useState<DuplicateCustomerMatch[]>([]);
  const [showPreferences, setShowPreferences] = React.useState<boolean>(
    Boolean(
      variant === "page" ||
        initialData?.preferred_delivery_time ||
        initialData?.delivery_instructions ||
        initialData?.payment_terms === "credit",
    ),
  );

  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: {
      business_name: initialData?.business_name ?? "",
      contact_person_name: initialData?.contact_person_name ?? "",
      mobile_number: initialData?.mobile_number ?? "",
      alternate_mobile_number: initialData?.alternate_mobile_number ?? "",
      email: initialData?.email ?? "",
      customer_type: initialData?.customer_type ?? "restaurant",
      delivery_address: initialData?.delivery_address ?? "",
      gps_location: initialData?.gps_location ?? "",
      gstin: initialData?.gstin ?? "",
      preferred_ordering_method:
        initialData?.preferred_ordering_method ?? "whatsapp",
      status: initialData?.status ?? "active",
      notes: initialData?.notes ?? "",
      preferred_delivery_time: initialData?.preferred_delivery_time ?? "",
      delivery_instructions: initialData?.delivery_instructions ?? "",
      preferred_payment_method: initialData?.preferred_payment_method ?? "upi",
      payment_terms: initialData?.payment_terms ?? "immediate",
      credit_limit: initialData?.credit_limit ?? "",
      payment_due_days:
        initialData?.payment_due_days !== null &&
        initialData?.payment_due_days !== undefined
          ? String(initialData.payment_due_days)
          : "",
    },
  });

  React.useEffect(() => {
    onSubmittingChange?.(form.formState.isSubmitting);
  }, [form.formState.isSubmitting, onSubmittingChange]);

  const paymentTerms = form.watch("payment_terms");
  const watchedMobile = form.watch("mobile_number");
  const watchedBusiness = form.watch("business_name");
  const watchedGstin = form.watch("gstin");

  React.useEffect(() => {
    const hasLookup =
      (watchedMobile && watchedMobile.length >= 10) ||
      (watchedBusiness && watchedBusiness.length >= 3) ||
      (watchedGstin && watchedGstin.length >= 10);
    if (!hasLookup) {
      setDuplicates([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const matches = await customersService.checkDuplicates({
          mobile_number: watchedMobile && watchedMobile.length >= 10 ? watchedMobile : undefined,
          business_name:
            watchedBusiness && watchedBusiness.length >= 3 ? watchedBusiness : undefined,
          gstin: watchedGstin && watchedGstin.length >= 10 ? watchedGstin : undefined,
          exclude_id: initialData?.id,
        });
        setDuplicates(matches);
      } catch {
        // Ignore transient lookup errors
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [watchedMobile, watchedBusiness, watchedGstin, initialData?.id]);

  const handleFormSubmit = async (values: CustomerFormValues) => {
    setServerError(null);
    const payload: CustomerPayload = {
      business_name: values.business_name,
      contact_person_name: values.contact_person_name,
      mobile_number: values.mobile_number,
      alternate_mobile_number: values.alternate_mobile_number || null,
      email: values.email || null,
      customer_type: values.customer_type,
      delivery_address: values.delivery_address,
      gps_location: values.gps_location || null,
      gstin: values.gstin || null,
      preferred_ordering_method: values.preferred_ordering_method,
      status: values.status,
      notes: values.notes || null,
      preferred_delivery_time: values.preferred_delivery_time || null,
      delivery_instructions: values.delivery_instructions || null,
      preferred_payment_method: values.preferred_payment_method,
      payment_terms: values.payment_terms,
      credit_limit:
        values.payment_terms === "credit" && values.credit_limit
          ? values.credit_limit
          : null,
      payment_due_days:
        values.payment_terms === "credit" && values.payment_due_days
          ? Number(values.payment_due_days)
          : null,
    };

    try {
      await onSubmit(payload);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to save customer.");
    }
  };

  const isModal = variant === "modal";

  const businessFields = (
    <div className="grid gap-3.5 sm:grid-cols-2">
      <div className="space-y-1.5">
        <label htmlFor="business_name" className="text-xs font-semibold text-foreground/80">
          Business Name *
        </label>
        <Input
          id="business_name"
          placeholder="Spice Garden Restaurant"
          {...form.register("business_name")}
        />
        {form.formState.errors.business_name ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.business_name.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="contact_person_name" className="text-xs font-semibold text-foreground/80">
          Contact Person Name *
        </label>
        <Input
          id="contact_person_name"
          placeholder="Ankit Verma"
          {...form.register("contact_person_name")}
        />
        {form.formState.errors.contact_person_name ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.contact_person_name.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="mobile_number" className="text-xs font-semibold text-foreground/80">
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
        <label htmlFor="alternate_mobile_number" className="text-xs font-semibold text-foreground/80">
          Alternate Mobile
        </label>
        <Input
          id="alternate_mobile_number"
          placeholder="Optional"
          {...form.register("alternate_mobile_number")}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="email" className="text-xs font-semibold text-foreground/80">
          Email Address
        </label>
        <Input
          id="email"
          type="email"
          placeholder="orders@spicegarden.in"
          {...form.register("email")}
        />
        {form.formState.errors.email ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.email.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="customer_type" className="text-xs font-semibold text-foreground/80">
          Customer Type *
        </label>
        <Controller
          control={form.control}
          name="customer_type"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="customer_type">
                <SelectValue placeholder="Select customer type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="restaurant">Restaurant</SelectItem>
                <SelectItem value="hotel">Hotel</SelectItem>
                <SelectItem value="cafe">Café</SelectItem>
                <SelectItem value="caterer">Caterer</SelectItem>
                <SelectItem value="street_food_vendor">Street Food Vendor</SelectItem>
                <SelectItem value="vegetable_seller">Vegetable Seller</SelectItem>
                <SelectItem value="fruit_seller">Fruit Seller</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="preferred_ordering_method" className="text-xs font-semibold text-foreground/80">
          Preferred Ordering Method *
        </label>
        <Controller
          control={form.control}
          name="preferred_ordering_method"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="preferred_ordering_method">
                <SelectValue placeholder="Select ordering method" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="phone_call">Phone Call</SelectItem>
                <SelectItem value="web_portal">Web Portal</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="status" className="text-xs font-semibold text-foreground/80">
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

      <div className="space-y-1.5">
        <label htmlFor="gstin" className="text-xs font-semibold text-foreground/80">
          GSTIN
        </label>
        <Input id="gstin" placeholder="Optional" {...form.register("gstin")} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="gps_location" className="text-xs font-semibold text-foreground/80">
          GPS Location
        </label>
        <Input
          id="gps_location"
          placeholder="e.g. 18.5204,73.8567"
          {...form.register("gps_location")}
        />
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <label htmlFor="delivery_address" className="text-xs font-semibold text-foreground/80">
          Delivery Address *
        </label>
        <Input
          id="delivery_address"
          placeholder="Shop 12, MG Road, Pune"
          {...form.register("delivery_address")}
        />
        {form.formState.errors.delivery_address ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.delivery_address.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <label htmlFor="notes" className="text-xs font-semibold text-foreground/80">
          Notes
        </label>
        <Input id="notes" placeholder="Optional operational notes" {...form.register("notes")} />
      </div>
    </div>
  );

  const preferenceFields = (
    <div className="grid gap-3.5 sm:grid-cols-2">
      <div className="space-y-1.5">
        <label htmlFor="preferred_delivery_time" className="text-xs font-semibold text-foreground/80">
          Preferred Delivery Time
        </label>
        <Input
          id="preferred_delivery_time"
          placeholder="e.g. 06:00 AM - 08:00 AM"
          {...form.register("preferred_delivery_time")}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="delivery_instructions" className="text-xs font-semibold text-foreground/80">
          Delivery Instructions
        </label>
        <Input
          id="delivery_instructions"
          placeholder="Back kitchen entrance"
          {...form.register("delivery_instructions")}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="preferred_payment_method" className="text-xs font-semibold text-foreground/80">
          Payment Method
        </label>
        <Controller
          control={form.control}
          name="preferred_payment_method"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="preferred_payment_method">
                <SelectValue placeholder="Select payment method" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="upi">UPI</SelectItem>
                <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="payment_terms" className="text-xs font-semibold text-foreground/80">
          Payment Terms
        </label>
        <Controller
          control={form.control}
          name="payment_terms"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="payment_terms">
                <SelectValue placeholder="Select payment terms" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="immediate">Immediate</SelectItem>
                <SelectItem value="daily">Daily</SelectItem>
                <SelectItem value="weekly">Weekly</SelectItem>
                <SelectItem value="credit">Credit</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      </div>

      {paymentTerms === "credit" ? (
        <>
          <div className="space-y-1.5">
            <label htmlFor="credit_limit" className="text-xs font-semibold text-foreground/80">
              Credit Limit (INR)
            </label>
            <Input
              id="credit_limit"
              type="number"
              step="0.01"
              placeholder="25000.00"
              {...form.register("credit_limit")}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="payment_due_days" className="text-xs font-semibold text-foreground/80">
              Payment Due Days
            </label>
            <Input
              id="payment_due_days"
              type="number"
              placeholder="15"
              {...form.register("payment_due_days")}
            />
          </div>
        </>
      ) : null}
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
          className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {serverError}
        </div>
      ) : null}

      {duplicates.length > 0 ? (
        <div className="rounded-md border border-accent/50 bg-accent/10 p-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <AlertTriangle className="h-4 w-4 text-accent" />
            Potential Duplicate Customer(s) Detected
          </div>
          <ul className="mt-1 space-y-0.5 text-muted-foreground">
            {duplicates.map((d) => (
              <li key={d.id}>
                {d.business_name} ({d.customer_code}) · {d.mobile_number} —{" "}
                <span className="font-medium text-foreground">{d.match_reason}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {isModal ? (
        <>
          {businessFields}

          <div className="rounded-xl border border-border bg-muted/20 p-3.5">
            <button
              type="button"
              onClick={() => setShowPreferences((prev) => !prev)}
              className="flex w-full items-center justify-between text-left"
            >
              <div>
                <p className="text-xs font-bold text-foreground">
                  Delivery &amp; Payment Preferences (Optional)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Delivery window, instructions, payment method, and credit terms.
                </p>
              </div>
              <span className="text-xs font-semibold text-primary">
                {showPreferences ? "Hide" : "Configure"}
              </span>
            </button>
            {showPreferences ? (
              <div className="mt-3 border-t border-border pt-3">{preferenceFields}</div>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <DashboardCard
            title="Business & Contact Details"
            description="Portal login is optional for customers ordering via WhatsApp or phone."
            icon={<Building2 className="h-4 w-4" />}
          >
            {businessFields}
          </DashboardCard>

          <DashboardCard
            title="Delivery & Payment Preferences"
            description="Delivery window, instructions, payment method, and credit terms."
            icon={<Truck className="h-4 w-4" />}
          >
            {preferenceFields}
          </DashboardCard>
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
