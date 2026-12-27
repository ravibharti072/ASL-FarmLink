"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  Building2,
  Clock,
  Globe,
  IndianRupee,
  Loader2,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { AppShell } from "@/components/layouts/app-shell";
import { ErrorState } from "@/components/shared/error-state";
import { KpiCard } from "@/components/shared/kpi-card";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { formatBusinessDateTime } from "@/lib/utils";
import { systemService } from "@/services/system.service";

const SAFE_URL_RE = /^(https?:\/\/|\/(?!\/))[^\r\n\t\x00]*$/i;
const MONEY_RE = /^\d+(\.\d{1,2})?$/;

const companySettingsSchema = z.object({
  company_name: z.string().trim().min(2, "Company name is required").max(150),
  logo_url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || SAFE_URL_RE.test(v), {
      message: "Logo URL must be a valid http(s) URL or relative path",
    })
    .optional()
    .or(z.literal("")),
  contact_number: z.string().trim().max(30).optional().or(z.literal("")),
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("")),
  business_address: z.string().trim().max(500).optional().or(z.literal("")),
  currency: z.literal("INR"),
  timezone: z.literal("Asia/Kolkata"),
  order_cutoff_time: z
    .string()
    .regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "Use HH:MM 24-hour format"),
  minimum_order_value: z
    .string()
    .trim()
    .refine((v) => MONEY_RE.test(v), {
      message: "Enter a valid non-negative amount (up to 2 decimals)",
    }),
  default_packing_mode: z.enum(["farm", "central_store"]),
});

type SettingsValues = z.infer<typeof companySettingsSchema>;

function formatMinOrder(value: string | undefined): string {
  if (!value) return "₹0.00";
  const num = Number(value);
  if (Number.isNaN(num)) return `₹${value}`;
  return `₹${num.toFixed(2)}`;
}

export default function CompanySettingsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [logoError, setLogoError] = React.useState(false);

  const query = useQuery({
    queryKey: ["company-settings"],
    queryFn: systemService.getCompanySettings,
  });

  const form = useForm<SettingsValues>({
    resolver: zodResolver(companySettingsSchema),
    defaultValues: {
      company_name: "Aerostate Lab — ASL FarmLink",
      logo_url: "",
      contact_number: "",
      email: "",
      business_address: "",
      currency: "INR",
      timezone: "Asia/Kolkata",
      order_cutoff_time: "20:00",
      minimum_order_value: "0.00",
      default_packing_mode: "farm",
    },
  });

  const resetToSaved = React.useCallback(() => {
    if (!query.data) return;
    form.reset({
      company_name: query.data.company_name,
      logo_url: query.data.logo_url ?? "",
      contact_number: query.data.contact_number ?? "",
      email: query.data.email ?? "",
      business_address: query.data.business_address ?? "",
      currency: "INR",
      timezone: "Asia/Kolkata",
      order_cutoff_time: query.data.order_cutoff_time ?? "20:00",
      minimum_order_value: query.data.minimum_order_value ?? "0.00",
      default_packing_mode: query.data.default_packing_mode ?? "farm",
    });
    setLogoError(false);
  }, [query.data, form]);

  React.useEffect(() => {
    resetToSaved();
  }, [resetToSaved]);

  const watchedLogoUrl = (form.watch("logo_url") ?? "").trim();
  React.useEffect(() => {
    setLogoError(false);
  }, [watchedLogoUrl]);

  const showLogoPreview = Boolean(watchedLogoUrl && SAFE_URL_RE.test(watchedLogoUrl) && !logoError);

  const mutation = useMutation({
    mutationFn: (values: SettingsValues) =>
      systemService.updateCompanySettings({
        company_name: values.company_name,
        logo_url: values.logo_url || null,
        contact_number: values.contact_number || null,
        email: values.email || null,
        business_address: values.business_address || null,
        currency: "INR",
        timezone: "Asia/Kolkata",
        order_cutoff_time: values.order_cutoff_time,
        minimum_order_value: values.minimum_order_value,
        default_packing_mode: values.default_packing_mode,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["company-settings"], updated);
      void queryClient.invalidateQueries({ queryKey: ["company-settings"] });
      notify({ title: "Company settings saved", variant: "success" });
    },
    onError: (err: Error) =>
      notify({
        title: "Failed to save settings",
        description: err.message,
        variant: "destructive",
      }),
  });

  const saved = query.data;
  const isDirty = form.formState.isDirty;

  return (
    <RouteGuard requiredPermissions={["settings.manage"]}>
      <AppShell>
        {/* Flat title row matching Users / Farmers / Customers / Products */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
            Settings
          </h1>
        </div>

        {/* 4-column KPI strip with signature teal hero card */}
        {query.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
            <Skeleton className="h-[108px] w-full rounded-2xl" />
          </div>
        ) : saved ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Order Cutoff (IST)"
              value={saved.order_cutoff_time ?? "20:00"}
              icon={Clock}
              variant="hero"
            />
            <KpiCard
              label="Minimum Order"
              value={formatMinOrder(saved.minimum_order_value)}
              icon={IndianRupee}
              theme="green"
            />
            <KpiCard
              label="Timezone"
              value={saved.timezone}
              icon={Globe}
              theme="amber"
            />
            <KpiCard
              label="Currency"
              value={saved.currency}
              icon={Banknote}
              theme="teal"
            />
          </div>
        ) : null}

        {/* Unified configuration card */}
        {query.isLoading ? (
          <Card className="overflow-hidden rounded-2xl p-6 shadow-sm">
            <div className="space-y-4">
              <Skeleton className="h-7 w-48" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
              <Skeleton className="h-10 w-full" />
            </div>
          </Card>
        ) : query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        ) : (
          <form
            id="company-settings-form"
            onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
            noValidate
            className="space-y-4"
          >
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Left Card: Company Configuration */}
              <Card className="flex flex-col overflow-hidden rounded-2xl shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <Building2 className="h-5 w-5 shrink-0 text-primary" />
                    <div>
                      <h2 className="text-base font-bold leading-tight text-foreground">
                        Company Configuration
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Branding and contact details for invoices and portals.
                      </p>
                    </div>
                  </div>
                  <StatusBadge variant="neutral">
                    {saved?.updated_at
                      ? `Updated ${formatBusinessDateTime(saved.updated_at)}`
                      : "Not yet updated"}
                  </StatusBadge>
                </div>

                <div className="grid flex-1 gap-4 p-5 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="company_name"
                      className="text-xs font-semibold text-foreground"
                    >
                      Company Name <span className="text-destructive">*</span>
                    </label>
                    <Input id="company_name" {...form.register("company_name")} />
                    {form.formState.errors.company_name ? (
                      <p role="alert" className="text-xs text-destructive">
                        {form.formState.errors.company_name.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="logo_url"
                      className="text-xs font-semibold text-foreground"
                    >
                      Company Logo URL
                    </label>
                    <div className="flex items-center gap-2.5">
                      <Input
                        id="logo_url"
                        placeholder="https://example.com/logo.png"
                        {...form.register("logo_url")}
                      />
                      {showLogoPreview ? (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40 p-1">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={watchedLogoUrl}
                            alt="Company logo preview"
                            className="h-full w-full object-contain"
                            onError={() => setLogoError(true)}
                          />
                        </div>
                      ) : null}
                    </div>
                    {form.formState.errors.logo_url ? (
                      <p role="alert" className="text-xs text-destructive">
                        {form.formState.errors.logo_url.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="contact_number"
                      className="text-xs font-semibold text-foreground"
                    >
                      Contact Number
                    </label>
                    <Input
                      id="contact_number"
                      placeholder="+91 98765 43210"
                      className="tabular-nums"
                      {...form.register("contact_number")}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="email"
                      className="text-xs font-semibold text-foreground"
                    >
                      Email Address
                    </label>
                    <Input
                      id="email"
                      type="email"
                      placeholder="ops@aerostatelab.com"
                      {...form.register("email")}
                    />
                    {form.formState.errors.email ? (
                      <p role="alert" className="text-xs text-destructive">
                        {form.formState.errors.email.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="business_address"
                      className="text-xs font-semibold text-foreground"
                    >
                      Business Address
                    </label>
                    <Input
                      id="business_address"
                      placeholder="Registered office and warehouse address"
                      {...form.register("business_address")}
                    />
                  </div>
                </div>
              </Card>

              {/* Right Card: Regional & Ordering Defaults */}
              <Card className="flex flex-col overflow-hidden rounded-2xl shadow-sm">
                <div className="flex items-center gap-2.5 border-b border-border px-5 py-4">
                  <SlidersHorizontal className="h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <h2 className="text-base font-bold leading-tight text-foreground">
                      Regional &amp; Ordering Defaults
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Currency, timezone, cutoff time, minimum order, and packing mode.
                    </p>
                  </div>
                </div>

                <div className="grid flex-1 gap-4 p-5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="currency"
                      className="text-xs font-semibold text-foreground"
                    >
                      Currency
                    </label>
                    <Input
                      id="currency"
                      readOnly
                      value="INR"
                      className="bg-muted/40 text-muted-foreground"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="timezone"
                      className="text-xs font-semibold text-foreground"
                    >
                      Business Timezone
                    </label>
                    <Input
                      id="timezone"
                      readOnly
                      value="Asia/Kolkata"
                      className="bg-muted/40 text-muted-foreground"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="order_cutoff_time"
                      className="text-xs font-semibold text-foreground"
                    >
                      Daily Order Cutoff Time (IST)
                    </label>
                    <Input
                      id="order_cutoff_time"
                      type="time"
                      className="tabular-nums"
                      {...form.register("order_cutoff_time")}
                    />
                    {form.formState.errors.order_cutoff_time ? (
                      <p role="alert" className="text-xs text-destructive">
                        {form.formState.errors.order_cutoff_time.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="minimum_order_value"
                      className="text-xs font-semibold text-foreground"
                    >
                      Minimum Order Value (₹)
                    </label>
                    <Input
                      id="minimum_order_value"
                      type="number"
                      step="0.01"
                      min="0"
                      className="tabular-nums"
                      {...form.register("minimum_order_value")}
                    />
                    {form.formState.errors.minimum_order_value ? (
                      <p role="alert" className="text-xs text-destructive">
                        {form.formState.errors.minimum_order_value.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="default_packing_mode"
                      className="text-xs font-semibold text-foreground"
                    >
                      Default Packing Mode
                    </label>
                    <Select
                      value={form.watch("default_packing_mode")}
                      onValueChange={(value) =>
                        form.setValue(
                          "default_packing_mode",
                          value as "farm" | "central_store",
                          { shouldDirty: true, shouldValidate: true },
                        )
                      }
                    >
                      <SelectTrigger id="default_packing_mode">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="farm">
                          Pack at Farm (send materials to farmers)
                        </SelectItem>
                        <SelectItem value="central_store">
                          Pack at Central Store (pack at warehouse)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Controls where new packing tasks default. Switch anytime without changing workflows.
                    </p>
                  </div>
                </div>
              </Card>
            </div>

            {/* Unified bottom action bar */}
            <Card className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted/40 px-5 py-3.5 shadow-sm">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {isDirty ? (
                  <>
                    <span className="h-2 w-2 rounded-full bg-warning" />
                    <span className="font-medium text-foreground">Unsaved changes</span>
                  </>
                ) : (
                  <span>All changes saved</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!isDirty || mutation.isPending}
                  onClick={resetToSaved}
                >
                  Reset
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={mutation.isPending}
                >
                  {mutation.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="h-3.5 w-3.5" />
                      Save Changes
                    </>
                  )}
                </Button>
              </div>
            </Card>
          </form>
        )}
      </AppShell>
    </RouteGuard>
  );
}
