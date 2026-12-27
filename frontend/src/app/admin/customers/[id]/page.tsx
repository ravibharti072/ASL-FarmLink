"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2, KeyRound, Pencil, Truck } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DashboardCard } from "@/components/shared/dashboard-card";
import { DocumentsPanel } from "@/components/shared/documents-panel";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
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

export default function CustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const customerId = params.id;
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [confirmToggle, setConfirmToggle] = React.useState(false);
  const [accountOpen, setAccountOpen] = React.useState(false);
  const [portalPassword, setPortalPassword] = React.useState("");
  const [resetToken, setResetToken] = React.useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ["admin-customer-detail", customerId],
    queryFn: () => customersService.getDetail(customerId),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-customer-detail", customerId] });
    void queryClient.invalidateQueries({ queryKey: ["admin-customers"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
  };

  const toggleStatusMut = useMutation({
    mutationFn: () =>
      detailQuery.data?.status === "active"
        ? customersService.deactivate(customerId)
        : customersService.activate(customerId),
    onSuccess: (updated) => {
      setConfirmToggle(false);
      refresh();
      notify({
        title: `Customer ${updated.status === "active" ? "activated" : "deactivated"}`,
        variant: updated.status === "active" ? "success" : "warning",
      });
    },
  });

  const provisionMut = useMutation({
    mutationFn: () =>
      customersService.provisionAccount(customerId, {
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
        ? customersService.activateAccount(customerId)
        : customersService.deactivateAccount(customerId),
    onSuccess: (res) => {
      refresh();
      notify({ title: res.message, variant: "success" });
    },
  });

  const resetPwdMut = useMutation({
    mutationFn: () => customersService.resetAccountPassword(customerId),
    onSuccess: (res) => {
      setResetToken(res.reset_token);
      notify({ title: "Password reset token generated", variant: "success" });
    },
  });

  const customer = detailQuery.data;

  return (
    <RouteGuard requiredPermissions={["customers.read"]}>
      <AppShell>
        <PageHeader
          title={
            customer
              ? `${customer.business_name} (${customer.customer_code})`
              : "Customer Details"
          }
          description={
            customer
              ? `${customer.contact_person_name} · ${customer.mobile_number}`
              : "Loading..."
          }
          badge={
            customer ? (
              <StatusBadge variant={customer.status === "active" ? "success" : "destructive"}>
                {customer.status}
              </StatusBadge>
            ) : null
          }
          actions={
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/customers">
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Link>
              </Button>
              {customer && hasPermission("customers.update") ? (
                <>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/admin/customers/${customer.id}/edit`}>
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Link>
                  </Button>
                  <Button
                    size="sm"
                    variant={customer.status === "active" ? "destructive" : "default"}
                    onClick={() => setConfirmToggle(true)}
                  >
                    {customer.status === "active" ? "Deactivate" : "Activate"}
                  </Button>
                </>
              ) : null}
            </div>
          }
        />

        {detailQuery.isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : detailQuery.isError ? (
          <ErrorState
            message={detailQuery.error.message}
            onRetry={() => void detailQuery.refetch()}
          />
        ) : customer ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <DashboardCard title="Business Profile" icon={<Building2 className="h-4 w-4" />}>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">Customer Type</dt>
                  <dd className="font-medium capitalize">
                    {customer.customer_type.replace(/_/g, " ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Ordering Channel</dt>
                  <dd className="font-medium capitalize">
                    {customer.preferred_ordering_method.replace(/_/g, " ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Email</dt>
                  <dd className="font-medium">{customer.email ?? "-"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">GSTIN</dt>
                  <dd className="font-mono font-medium">{customer.gstin ?? "-"}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Delivery Address</dt>
                  <dd className="font-medium">{customer.delivery_address}</dd>
                </div>
                {customer.gps_location ? (
                  <div className="col-span-2">
                    <dt className="text-muted-foreground">GPS Location</dt>
                    <dd className="font-mono font-medium">{customer.gps_location}</dd>
                  </div>
                ) : null}
              </dl>
            </DashboardCard>

            <DashboardCard title="Delivery & Payment Preferences" icon={<Truck className="h-4 w-4" />}>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">Preferred Delivery Time</dt>
                  <dd className="font-medium">{customer.preferred_delivery_time ?? "-"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Payment Method</dt>
                  <dd className="font-medium uppercase">
                    {customer.preferred_payment_method.replace(/_/g, " ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Payment Terms</dt>
                  <dd className="font-medium capitalize">{customer.payment_terms}</dd>
                </div>
                {customer.payment_terms === "credit" ? (
                  <div>
                    <dt className="text-muted-foreground">Credit Limit / Due Days</dt>
                    <dd className="font-medium">
                      ₹{customer.credit_limit ?? "0.00"} ({customer.payment_due_days ?? 0} days)
                    </dd>
                  </div>
                ) : null}
                {customer.delivery_instructions ? (
                  <div className="col-span-2">
                    <dt className="text-muted-foreground">Delivery Instructions</dt>
                    <dd className="font-medium">{customer.delivery_instructions}</dd>
                  </div>
                ) : null}
              </dl>
            </DashboardCard>

            <DashboardCard
              title="Customer Portal Login (Optional)"
              description="Customers ordering via WhatsApp or phone do not require portal credentials."
              icon={<KeyRound className="h-4 w-4" />}
              className="lg:col-span-2"
            >
              {customer.linked_user_id ? (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span>Portal Account Status:</span>
                      <StatusBadge
                        variant={
                          customer.linked_user_status === "active"
                            ? "success"
                            : "destructive"
                        }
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
                            onClick={() => toggleAccountMut.mutate(false)}
                          >
                            Deactivate Login
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => toggleAccountMut.mutate(true)}
                          >
                            Activate Login
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => resetPwdMut.mutate()}
                        >
                          Initiate Password Reset
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  {resetToken ? (
                    <div className="rounded-md border bg-muted/40 p-3">
                      <p className="font-semibold">One-Time Password Reset Token:</p>
                      <p className="mt-1 break-all font-mono">{resetToken}</p>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="flex items-center justify-between text-xs">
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
            </DashboardCard>

            <DocumentsPanel
              entityType="customer"
              entityId={customerId}
              title="KYC & Compliance Documents"
              description="Upload GST Certificate, FSSAI license, or PAN card (JPEG, PNG, WebP, or PDF, max 5 MB)."
              allowedDocTypes={["gst_certificate", "fssai", "pan", "other"]}
              defaultDocType="gst_certificate"
              canUpload={hasPermission("customers.update")}
            />
          </div>
        ) : null}

        <Dialog open={accountOpen} onOpenChange={setAccountOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Customer Portal Login</DialogTitle>
              <DialogDescription>
                Provisions a scoped customer user account restricted to this business only.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                provisionMut.mutate();
              }}
              className="space-y-3"
            >
              <div className="space-y-1">
                <label className="text-xs font-medium">Initial Password (min 10 chars)</label>
                <Input
                  type="password"
                  required
                  minLength={10}
                  value={portalPassword}
                  onChange={(e) => setPortalPassword(e.target.value)}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setAccountOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={provisionMut.isPending}>
                  {provisionMut.isPending ? "Creating..." : "Create Login"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={confirmToggle}
          onOpenChange={setConfirmToggle}
          title={
            customer?.status === "active" ? "Deactivate Customer" : "Activate Customer"
          }
          description="Confirm updating this customer's operational status."
          variant={customer?.status === "active" ? "destructive" : "default"}
          onConfirm={() => toggleStatusMut.mutate()}
        />
      </AppShell>
    </RouteGuard>
  );
}
