"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FarmerPortalShell, useFarmerLang } from "@/features/farmer-portal/farmer-portal-shell";
import { todayBusinessISO } from "@/lib/utils";
import { farmerPortalService } from "@/services/whatsapp.service";

function todayISO() {
  return todayBusinessISO();
}

export default function FarmerAvailabilityPage() {
  const [lang, setLang] = useFarmerLang();
  const queryClient = useQueryClient();

  const availQuery = useQuery({
    queryKey: ["farmer-portal-availability"],
    queryFn: () => farmerPortalService.listAvailability(),
  });

  const [productName, setProductName] = React.useState("");
  const [quantity, setQuantity] = React.useState("");
  const [unit, setUnit] = React.useState("kg");
  const [price, setPrice] = React.useState("");
  const [availDate, setAvailDate] = React.useState(todayISO);

  const addMutation = useMutation({
    mutationFn: () =>
      farmerPortalService.addAvailability({
        product_name: productName,
        available_quantity: quantity,
        unit,
        expected_purchase_price: price,
        availability_date: availDate,
      }),
    onSuccess: () => {
      setFormError(null);
      setProductName("");
      setQuantity("");
      setPrice("");
      queryClient.invalidateQueries({ queryKey: ["farmer-portal-availability"] });
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const updateMutation = useMutation({
    mutationFn: (vars: { id: string; available_quantity: string; expected_purchase_price: string }) =>
      farmerPortalService.updateAvailability(vars.id, {
        available_quantity: vars.available_quantity,
        expected_purchase_price: vars.expected_purchase_price,
      }),
    onSuccess: () => {
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ["farmer-portal-availability"] });
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const [drafts, setDrafts] = React.useState<Record<string, { qty: string; price: string }>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  return (
    <FarmerPortalShell lang={lang} onToggleLang={() => setLang(lang === "hi" ? "en" : "hi")}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {lang === "hi" ? "उपलब्ध उपज और मूल्य" : "Produce Availability & Asking Price"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {lang === "hi"
              ? "अपनी उपलब्ध फसल की मात्रा और अपेक्षित मूल्य दर्ज करें या बदलें।"
              : "Add or update your available crop quantities and expected purchase prices."}
          </p>
        </div>

        {formError ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {formError}
          </p>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {lang === "hi" ? "नई उपलब्धता जोड़ें" : "Add Available Produce"}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-5">
            <Input
              placeholder={lang === "hi" ? "फसल का नाम (उदा. टमाटर)" : "Product name"}
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
            />
            <Input
              type="number"
              step="0.5"
              min="0.1"
              placeholder={lang === "hi" ? "मात्रा" : "Qty"}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="kg">kg</option>
              <option value="quintal">quintal</option>
              <option value="piece">piece</option>
              <option value="crate">crate</option>
            </select>
            <Input
              type="number"
              step="0.01"
              min="0"
              placeholder={lang === "hi" ? "मूल्य (₹)" : "Price (₹)"}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
            <div className="flex gap-2">
              <Input
                type="date"
                value={availDate}
                onChange={(e) => setAvailDate(e.target.value)}
              />
              <Button
                size="sm"
                onClick={() => addMutation.mutate()}
                disabled={!productName || !quantity || !price || addMutation.isPending}
              >
                {lang === "hi" ? "जोड़ें" : "Add"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {formError ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {formError}
          </p>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {lang === "hi" ? "मेरी उपलब्ध फसलें" : "My Listed Produce"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {(availQuery.data ?? []).map((item) => {
              const draft = drafts[item.id] ?? {
                qty: item.available_quantity,
                price: item.expected_purchase_price,
              };
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm"
                >
                  <div>
                    <div className="font-medium">{item.product_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.availability_date} · {item.unit}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      step="0.5"
                      value={draft.qty}
                      onChange={(e) =>
                        setDrafts({ ...drafts, [item.id]: { ...draft, qty: e.target.value } })
                      }
                      className="w-24"
                    />
                    <Input
                      type="number"
                      step="0.01"
                      value={draft.price}
                      onChange={(e) =>
                        setDrafts({ ...drafts, [item.id]: { ...draft, price: e.target.value } })
                      }
                      className="w-24"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        updateMutation.mutate({
                          id: item.id,
                          available_quantity: draft.qty,
                          expected_purchase_price: draft.price,
                        })
                      }
                      disabled={updateMutation.isPending}
                    >
                      {lang === "hi" ? "अपडेट" : "Update"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </FarmerPortalShell>
  );
}
