"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, CheckCircle2, Loader2, Package, Save } from "lucide-react";
import { Controller, useForm } from "react-hook-form";

import { StatusBadge } from "@/components/ui/badge";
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
import { productFormSchema, type ProductFormValues } from "@/schemas/product";
import { productsService, type ProductPayload } from "@/services/products.service";
import type { ProductDetail } from "@/types/product";

interface ProductFormProps {
  initialData?: ProductDetail;
  onSubmit: (payload: ProductPayload) => Promise<void>;
  submitLabel: string;
  variant?: "page" | "modal";
  formId?: string;
  onCancel?: () => void;
  cancelLabel?: string;
  onSubmittingChange?: (isSubmitting: boolean) => void;
}

export function ProductForm({
  initialData,
  onSubmit,
  submitLabel,
  variant = "page",
  formId,
  onCancel,
  cancelLabel = "Cancel",
  onSubmittingChange,
}: ProductFormProps) {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [showConversions, setShowConversions] = React.useState<boolean>(
    Boolean(
      variant === "page" ||
        initialData?.crate_to_base_factor ||
        initialData?.bunch_to_base_factor,
    ),
  );

  const categoriesQuery = useQuery({
    queryKey: ["product-categories"],
    queryFn: () => productsService.listCategories(false),
  });

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: initialData?.name ?? "",
      hindi_name: initialData?.hindi_name ?? "",
      category_id: initialData?.category_id ?? "",
      base_unit: initialData?.base_unit ?? "kg",
      status: initialData?.status ?? "active",
      image_url: initialData?.image_url ?? "",
      alternative_names_text: (initialData?.alternative_names ?? []).join(", "),
      description: initialData?.description ?? "",
      crate_to_base_factor: initialData?.crate_to_base_factor ?? "",
      bunch_to_base_factor: initialData?.bunch_to_base_factor ?? "",
    },
  });

  React.useEffect(() => {
    onSubmittingChange?.(form.formState.isSubmitting);
  }, [form.formState.isSubmitting, onSubmittingChange]);

  React.useEffect(() => {
    if (!initialData && categoriesQuery.data && categoriesQuery.data.length > 0) {
      const current = form.getValues("category_id");
      if (!current) {
        form.setValue("category_id", categoriesQuery.data[0]!.id);
      }
    }
  }, [categoriesQuery.data, initialData, form]);

  const handleFormSubmit = async (values: ProductFormValues) => {
    setServerError(null);
    const alts = (values.alternative_names_text ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: ProductPayload = {
      name: values.name,
      hindi_name: values.hindi_name,
      category_id: values.category_id,
      base_unit: values.base_unit,
      status: values.status,
      image_url: values.image_url || null,
      alternative_names: alts,
      description: values.description || null,
      crate_to_base_factor: values.crate_to_base_factor || null,
      bunch_to_base_factor: values.bunch_to_base_factor || null,
    };

    try {
      await onSubmit(payload);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to save product.");
    }
  };

  const isModal = variant === "modal";
  const labelClass = isModal
    ? "text-xs font-semibold text-foreground/80"
    : "block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";

  const watchedName = form.watch("name");
  const watchedHindiName = form.watch("hindi_name");
  const watchedCategoryId = form.watch("category_id");
  const watchedBaseUnit = form.watch("base_unit");
  const watchedStatus = form.watch("status");
  const watchedCrate = form.watch("crate_to_base_factor");
  const watchedBunch = form.watch("bunch_to_base_factor");
  const watchedAlts = form.watch("alternative_names_text");

  const selectedCategoryName =
    categoriesQuery.data?.find((c) => c.id === watchedCategoryId)?.name ??
    (watchedCategoryId === initialData?.category_id ? initialData?.category_name : undefined) ??
    "Unassigned";

  const altCount = (watchedAlts ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean).length;

  const productFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <label htmlFor="name" className={labelClass}>
          Product Name (English) *
        </label>
        <Input id="name" placeholder="Tomato" {...form.register("name")} />
        {form.formState.errors.name ? (
          <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="hindi_name" className={labelClass}>
          Hindi Product Name *
        </label>
        <Input id="hindi_name" placeholder="टमाटर" {...form.register("hindi_name")} />
        {form.formState.errors.hindi_name ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.hindi_name.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="category_id" className={labelClass}>
          Category *
        </label>
        <Controller
          control={form.control}
          name="category_id"
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={field.onChange}
              disabled={categoriesQuery.isLoading}
            >
              <SelectTrigger id="category_id" ref={field.ref}>
                <SelectValue
                  placeholder={
                    categoriesQuery.isLoading ? "Loading categories..." : "Select category"
                  }
                />
              </SelectTrigger>
              <SelectContent className="w-[var(--radix-select-trigger-width)]">
                {(categoriesQuery.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {form.formState.errors.category_id ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.category_id.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="base_unit" className={labelClass}>
          Base Unit *
        </label>
        <Controller
          control={form.control}
          name="base_unit"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="base_unit" ref={field.ref}>
                <SelectValue placeholder="Select unit" />
              </SelectTrigger>
              <SelectContent className="w-[var(--radix-select-trigger-width)]">
                <SelectItem value="kg">kg</SelectItem>
                <SelectItem value="gram">gram</SelectItem>
                <SelectItem value="quintal">quintal</SelectItem>
                <SelectItem value="piece">piece</SelectItem>
                <SelectItem value="bunch">bunch</SelectItem>
                <SelectItem value="crate">crate</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
        {form.formState.errors.base_unit ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.base_unit.message}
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
              <SelectTrigger id="status" ref={field.ref}>
                <SelectValue placeholder="Select status" />
              </SelectTrigger>
              <SelectContent className="w-[var(--radix-select-trigger-width)]">
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
        {form.formState.errors.status ? (
          <p className="text-xs text-destructive">{form.formState.errors.status.message}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="image_url" className={labelClass}>
          Product Image URL
        </label>
        <Input
          id="image_url"
          placeholder="Optional image URL"
          {...form.register("image_url")}
        />
        {form.formState.errors.image_url ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.image_url.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <label htmlFor="alternative_names_text" className={labelClass}>
          Alternative / Local Names (comma-separated)
        </label>
        <Input
          id="alternative_names_text"
          placeholder="Tamatar, Desi Tomato, Hybrid Tamatar"
          {...form.register("alternative_names_text")}
        />
        {form.formState.errors.alternative_names_text ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.alternative_names_text.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <label htmlFor="description" className={labelClass}>
          Description
        </label>
        <Input
          id="description"
          placeholder="Optional description"
          {...form.register("description")}
        />
        {form.formState.errors.description ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.description.message}
          </p>
        ) : null}
      </div>
    </div>
  );

  const conversionFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <label htmlFor="crate_to_base_factor" className={labelClass}>
          1 Crate equals (in {watchedBaseUnit || "Base Unit"})
        </label>
        <Input
          id="crate_to_base_factor"
          type="number"
          step="0.001"
          min="0"
          placeholder="e.g. 20.000"
          className="tabular-nums"
          {...form.register("crate_to_base_factor")}
        />
        {form.formState.errors.crate_to_base_factor ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.crate_to_base_factor.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="bunch_to_base_factor" className={labelClass}>
          1 Bunch equals (in {watchedBaseUnit || "Base Unit"})
        </label>
        <Input
          id="bunch_to_base_factor"
          type="number"
          step="0.001"
          min="0"
          placeholder="e.g. 0.250"
          className="tabular-nums"
          {...form.register("bunch_to_base_factor")}
        />
        {form.formState.errors.bunch_to_base_factor ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.bunch_to_base_factor.message}
          </p>
        ) : null}
      </div>
    </div>
  );

  const submitButtonContent = form.formState.isSubmitting ? (
    <>
      <Loader2 className="h-4 w-4 animate-spin" />
      Saving...
    </>
  ) : (
    <>
      <Save className="h-4 w-4" />
      {submitLabel}
    </>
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
          {productFields}

          <div className="rounded-xl border border-border bg-muted/20 p-3.5">
            <button
              type="button"
              onClick={() => setShowConversions((prev) => !prev)}
              className="flex w-full items-center justify-between text-left"
            >
              <div>
                <p className="text-xs font-bold text-foreground">
                  Unit Conversions (Optional)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Configure crate or bunch conversion factors into the base unit.
                </p>
              </div>
              <span className="text-xs font-semibold text-primary">
                {showConversions ? "Hide" : "Configure"}
              </span>
            </button>
            {showConversions ? (
              <div className="mt-3 border-t border-border pt-3">{conversionFields}</div>
            ) : null}
          </div>

          {!formId ? (
            <div className="flex justify-end gap-2.5">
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
                {submitButtonContent}
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-6">
            <Card className="overflow-hidden rounded-2xl shadow-sm">
              <CardHeader className="border-b border-border px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Package className="h-4 w-4" />
                  </span>
                  <div>
                    <CardTitle className="text-[15px] font-bold text-foreground">
                      Product Catalogue Details
                    </CardTitle>
                    <CardDescription className="mt-0.5 text-xs">
                      Alternative names support future WhatsApp and AI order recognition.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-5">{productFields}</CardContent>
            </Card>

            <Card className="overflow-hidden rounded-2xl shadow-sm">
              <CardHeader className="border-b border-border px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <ArrowLeftRight className="h-4 w-4" />
                  </span>
                  <div>
                    <CardTitle className="text-[15px] font-bold text-foreground">
                      Unit Conversions (Optional)
                    </CardTitle>
                    <CardDescription className="mt-0.5 text-xs">
                      Configure product-specific crate or bunch conversion factors into the base
                      unit.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-5">{conversionFields}</CardContent>
            </Card>
          </div>

          <div className="space-y-4 lg:sticky lg:top-6">
            <Card className="aerostate-hero-card rounded-2xl border-transparent">
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/80">
                    Catalogue Preview
                  </p>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-white/80" />
                </div>
                <p className="mt-2 truncate text-xl font-extrabold leading-tight tracking-tight text-white">
                  {watchedName?.trim() || "Untitled Product"}
                </p>
                <p className="mt-0.5 truncate text-xs text-white/80">
                  {watchedHindiName?.trim() || "Hindi name pending"}
                  {initialData?.product_code ? ` • ${initialData.product_code}` : ""}
                </p>
              </CardContent>
            </Card>

            <Card className="overflow-hidden rounded-2xl shadow-sm">
              <CardHeader className="border-b border-border px-5 py-3.5">
                <CardTitle className="text-sm font-bold text-foreground">
                  Specification Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 p-5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Category</span>
                  <span className="truncate font-semibold text-foreground">
                    {selectedCategoryName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Base Unit</span>
                  <span className="font-semibold text-foreground">{watchedBaseUnit}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Status</span>
                  <StatusBadge variant={watchedStatus === "active" ? "success" : "destructive"}>
                    {watchedStatus}
                  </StatusBadge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Local Names</span>
                  <span className="font-semibold tabular-nums text-foreground">
                    {altCount} {altCount === 1 ? "alias" : "aliases"}
                  </span>
                </div>
                <div className="border-t border-border pt-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Crate Factor</span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {watchedCrate ? `1 = ${watchedCrate} ${watchedBaseUnit}` : "Not set"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Bunch Factor</span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {watchedBunch ? `1 = ${watchedBunch} ${watchedBaseUnit}` : "Not set"}
                    </span>
                  </div>
                </div>

                {!formId ? (
                  <div className="space-y-2 border-t border-border pt-4">
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={form.formState.isSubmitting}
                    >
                      {submitButtonContent}
                    </Button>
                    {onCancel ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        disabled={form.formState.isSubmitting}
                        onClick={onCancel}
                      >
                        {cancelLabel}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </form>
  );
}
