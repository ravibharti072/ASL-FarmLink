"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, KeyRound, Pencil, Truck, X } from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ErrorState } from "@/components/shared/error-state";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { customersService } from "@/services/customers.service";

interface CustomerDetailDialogProps {
  customerId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (customerId: string) => void;
}

function formatOrderingMethod(method: string): string {
  switch (method) {
    case "whatsapp":
      return "WhatsApp";
    case "web_portal":
      return "Web Portal";
    case "phone_call":
      return "Phone Call";
    default:
      return method.replace(/_/g, " ");
  }
}

function formatPaymentMethod(method: string): string {
  switch (method) {
    case "upi":
      return "UPI";
    case "bank_transfer":
      return "Bank Transfer";
    case "cash":
      return "Cash";
    default:
      return method.replace(/_/g, " ");
  }
}

export function CustomerDetailDialog({
  customerId,
  open,
  onOpenChange,
  onEdit,
}: CustomerDetailDialogProps) {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [confirmToggle, setConfirmToggle] = React.useState(false);
  const [accountOpen, setAccountOpen] = React.useState(false);
  const [portalPassword, setPortalPassword] = React.useState("");
  const [resetToken, setResetToken] = React.useState<string | null>(null);

  React.useEffect(() => {
    setResetToken(null);
  }, [customerId, open]);

  const detailQuery = useQuery({
    queryKey: ["admin-customer-detail", customerId],
    queryFn: () => customersService.getDetail(customerId!),
    enabled: Boolean(open && customerId),
  });

  const refresh = () => {
    if (customerId) {
      void queryClient.invalidateQueries({ queryKey: ["admin-customer-detail", customerId] });
    }
    void queryClient.invalidateQueries({ queryKey: ["admin-customers"] });
    void queryClient.invalidateQueries({ queryKey: ["customers-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
  };

  const toggleStatusMut = useMutation({
    mutationFn: () =>
      detailQuery.data?.status === "active"
        ? customersService.deactivate(customerId!)
        : customersService.activate(customerId!),
    onSuccess: (updated) => {
      setConfirmToggle(false);
      refresh();
      notify({
        title: `Customer ${updated.status === "active" ? "activated" : "deactivated"}`,
        variant: updated.status === "active" ? "success" : "warning",
      });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const provisionMut = useMutation({
    mutationFn: () =>
      customersService.provisionAccount(customerId!, {
        password: portalPassword,
        preferred_language: "en",
      }),
    onSuccess: () => {
      setAccountOpen(false);
      setPortalPassword("");
      refresh();
      notify({ title: "Portal account created", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const toggleAccountMut = useMutation({
    mutationFn: (activate: boolean) =>
      activate
        ? customersService.activateAccount(customerId!)
        : customersService.deactivateAccount(customerId!),
    onSuccess: (res) => {
      refresh();
      notify({ title: res.message, variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const resetPwdMut = useMutation({
    mutationFn: () => customersService.resetAccountPassword(customerId!),
    onSuccess: (res) => {
      setResetToken(res.reset_token);
      notify({ title: "Password reset token generated", variant: "success" });
    },
    onError: (err: Error) =>
      notify({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const customer = detailQuery.data;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          hideCloseButton
          className="max-w-4xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
        >
          <DialogHeader className="flex flex-col gap-3 border-b border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <DialogTitle className="text-[18px] font-extrabold text-foreground">
                  {customer
                    ? `${customer.business_name} (${customer.customer_code})`
                    : "Customer Details"}
                </DialogTitle>
                {customer ? (
                  <StatusBadge
                    variant={customer.status === "active" ? "success" : "destructive"}
                    className="capitalize"
                  >
                    {customer.status}
                  </StatusBadge>
                ) : null}
              </div>
              <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
                {customer
                  ? `${customer.contact_person_name} · ${customer.mobile_number}`
                  : "Loading customer profile..."}
              </DialogDescription>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {customer && hasPermission("customers.update") ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onOpenChange(false);
                      onEdit(customer.id);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Customer
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={customer.status === "active" ? "destructive" : "default"}
                    onClick={() => setConfirmToggle(true)}
                  >
                    {customer.status === "active" ? "Deactivate" : "Activate"}
                  </Button>
                </>
              ) : null}
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Close dialog"
                  className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </Button>
              </DialogClose>
            </div>
          </DialogHeader>

          <div className="max-h-[76vh] space-y-5 overflow-y-auto bg-background/50 p-5">
            {detailQuery.isLoading ? (
              <div className="space-y-5">
                <div className="grid gap-5 lg:grid-cols-2">
                  <Skeleton className="h-44 w-full rounded-2xl" />
                  <Skeleton className="h-44 w-full rounded-2xl" />
                </div>
                <Skeleton className="h-28 w-full rounded-2xl" />
              </div>
            ) : detailQuery.isError ? (
              <ErrorState
                message={detailQuery.error.message}
                onRetry={() => void detailQuery.refetch()}
              />
            ) : customer ? (
              <>
                <div className="grid gap-5 lg:grid-cols-2">
                  <Card className="overflow-hidden rounded-2xl shadow-sm">
                    <CardHeader className="border-b border-border px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Building2 className="h-4 w-4" />
                        </span>
                        <div>
                          <CardTitle className="text-[14px] font-bold text-foreground">
                            Business Profile
                          </CardTitle>
                          <CardDescription className="text-[11px]">
                            Business identity, contact, and delivery location.
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="p-5">
                      <dl className="grid grid-cols-2 gap-4 text-[13px]">
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Customer Type
                          </dt>
                          <dd className="font-medium capitalize text-foreground">
                            {customer.customer_type.replace(/_/g, " ")}
                          </dd>
                        </div>
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Ordering Channel
                          </dt>
                          <dd className="font-medium text-foreground">
                            {formatOrderingMethod(customer.preferred_ordering_method)}
                          </dd>
                        </div>
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Email
                          </dt>
                          <dd className="font-medium text-foreground">{customer.email ?? "-"}</dd>
                        </div>
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            GSTIN
                          </dt>
                          <dd className="font-medium tabular-nums text-foreground">
                            {customer.gstin ?? "-"}
                          </dd>
                        </div>
                        <div className="col-span-2 space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Delivery Address
                          </dt>
                          <dd className="font-medium text-foreground">
                            {customer.delivery_address}
                          </dd>
                        </div>
                        {customer.gps_location ? (
                          <div className="col-span-2 space-y-0.5">
                            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              GPS Location
                            </dt>
                            <dd className="font-medium tabular-nums text-foreground">
                              {customer.gps_location}
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    </CardContent>
                  </Card>

                  <Card className="overflow-hidden rounded-2xl shadow-sm">
                    <CardHeader className="border-b border-border px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Truck className="h-4 w-4" />
                        </span>
                        <div>
                          <CardTitle className="text-[14px] font-bold text-foreground">
                            Delivery &amp; Payment Preferences
                          </CardTitle>
                          <CardDescription className="text-[11px]">
                            Preferred schedule, billing terms, and instructions.
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="p-5">
                      <dl className="grid grid-cols-2 gap-4 text-[13px]">
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Preferred Delivery Time
                          </dt>
                          <dd className="font-medium text-foreground">
                            {customer.preferred_delivery_time ?? "-"}
                          </dd>
                        </div>
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Payment Method
                          </dt>
                          <dd className="font-medium text-foreground">
                            {formatPaymentMethod(customer.preferred_payment_method)}
                          </dd>
                        </div>
                        <div className="space-y-0.5">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Payment Terms
                          </dt>
                          <dd className="font-medium capitalize text-foreground">
                            {customer.payment_terms}
                          </dd>
                        </div>
                        {customer.payment_terms === "credit" ? (
                          <div className="space-y-0.5">
                            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Credit Limit / Due Days
                            </dt>
                            <dd className="font-medium tabular-nums text-foreground">
                              ₹{customer.credit_limit ?? "0.00"} ({customer.payment_due_days ?? 0}{" "}
                              days)
                            </dd>
                          </div>
                        ) : null}
                        {customer.delivery_instructions ? (
                          <div className="col-span-2 space-y-0.5">
                            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Delivery Instructions
                            </dt>
                            <dd className="font-medium text-foreground">
                              {customer.delivery_instructions}
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    </CardContent>
                  </Card>
                </div>

                <Card className="overflow-hidden rounded-2xl shadow-sm">
                  <CardHeader className="border-b border-border px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <KeyRound className="h-4 w-4" />
                      </span>
                      <div>
                        <CardTitle className="text-[14px] font-bold text-foreground">
                          Customer Portal Login (Optional)
                        </CardTitle>
                        <CardDescription className="text-[11px]">
                          Customers ordering via WhatsApp or phone do not require portal
                          credentials.
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-5">
                    {customer.linked_user_id ? (
                      <div className="space-y-3 text-[13px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground">Portal Account Status:</span>
                            <StatusBadge
                              variant={
                                customer.linked_user_status === "active"
                                  ? "success"
                                  : "destructive"
                              }
                              className="capitalize"
                            >
                              {customer.linked_user_status ?? "unknown"}
                            </StatusBadge>
                          </div>
                          {hasPermission("customers.update") ? (
                            <div className="flex flex-wrap gap-2">
                              {customer.linked_user_status === "active" ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={toggleAccountMut.isPending}
                                  onClick={() => toggleAccountMut.mutate(false)}
                                >
                                  Deactivate Login
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  disabled={toggleAccountMut.isPending}
                                  onClick={() => toggleAccountMut.mutate(true)}
                                >
                                  Activate Login
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={resetPwdMut.isPending}
                                onClick={() => resetPwdMut.mutate()}
                              >
                                Initiate Password Reset
                              </Button>
                            </div>
                          ) : null}
                        </div>
                        {resetToken ? (
                          <div className="rounded-xl border bg-muted/40 p-3 text-xs">
                            <p className="font-semibold">One-Time Password Reset Token:</p>
                            <p className="mt-1 break-all font-mono">{resetToken}</p>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                        <span className="text-muted-foreground">
                          No portal login configured for this customer.
                        </span>
                        {hasPermission("customers.update") ? (
                          <Button size="sm" onClick={() => setAccountOpen(true)}>
                            Create Portal Login
                          </Button>
                        ) : null}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={accountOpen} onOpenChange={setAccountOpen}>
        <DialogContent className="max-w-md gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl">
          <DialogHeader className="border-b border-border px-6 py-4 pr-12">
            <DialogTitle className="text-[17px] font-extrabold text-foreground">
              Create Customer Portal Login
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Provisions a scoped customer user account restricted to this business only.
            </DialogDescription>
          </DialogHeader>
          <form
            id="customer-dialog-portal-form"
            onSubmit={(e) => {
              e.preventDefault();
              provisionMut.mutate();
            }}
            className="space-y-3 px-6 py-5"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="dlg-portal-password"
                className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Initial Password (min 10 chars) *
              </label>
              <Input
                id="dlg-portal-password"
                type="password"
                required
                minLength={10}
                value={portalPassword}
                onChange={(e) => setPortalPassword(e.target.value)}
              />
            </div>
          </form>
          <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={provisionMut.isPending}
              onClick={() => setAccountOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="customer-dialog-portal-form"
              disabled={provisionMut.isPending}
            >
              {provisionMut.isPending ? "Creating..." : "Create Login"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmToggle}
        onOpenChange={setConfirmToggle}
        title={customer?.status === "active" ? "Deactivate Customer" : "Activate Customer"}
        description={
          customer?.status === "active"
            ? `${customer.business_name} will be excluded from active ordering workflows.`
            : `${customer?.business_name ?? "This customer"} will be marked active for ordering.`
        }
        variant={customer?.status === "active" ? "destructive" : "default"}
        onConfirm={() => toggleStatusMut.mutate()}
      />
    </>
  );
}
