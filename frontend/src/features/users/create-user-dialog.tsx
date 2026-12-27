"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Eye,
  EyeOff,
  Loader2,
  Shield,
  Sprout,
  Truck,
  UserCog,
  UserPlus,
} from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { customersService } from "@/services/customers.service";
import { employeesService } from "@/services/employees.service";
import { farmersService } from "@/services/farmers.service";
import { rolesService } from "@/services/roles.service";
import { usersService } from "@/services/users.service";
import type { CreateUserPayload, RoleItem } from "@/types/auth";

type UserPreset = "super_admin" | "employee" | "dispatch" | "customer" | "farmer";
type DispatchMode = "driver" | "manager";

const CREATE_USER_FORM_ID = "create-user-dialog-form";

const PRESET_CARDS: {
  key: UserPreset;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    key: "super_admin",
    label: "Super Admin",
    subtitle: "Full platform control (max 3)",
    icon: Shield,
  },
  {
    key: "employee",
    label: "Employee",
    subtitle: "Customers, farmers, orders & ops",
    icon: UserCog,
  },
  {
    key: "dispatch",
    label: "Dispatch",
    subtitle: "Delivery driver or route manager",
    icon: Truck,
  },
  {
    key: "customer",
    label: "Customer",
    subtitle: "B2B buyer portal account",
    icon: Building2,
  },
  {
    key: "farmer",
    label: "Farmer",
    subtitle: "Supplier portal account",
    icon: Sprout,
  },
];

function summarizeRolePermissions(role: RoleItem | undefined): string[] {
  if (!role) return [];
  const codes = new Set(role.permissions.map((p) => p.code));
  const labels: string[] = [];
  if (codes.has("customers.create") || codes.has("customers.update")) labels.push("Add/Edit Customers");
  else if (codes.has("customers.read")) labels.push("View Customers");
  if (codes.has("farmers.create") || codes.has("farmers.update")) labels.push("Add/Edit Farmers");
  else if (codes.has("farmers.read")) labels.push("View Farmers");
  if (codes.has("orders.create") || codes.has("orders.update")) labels.push("Take/Manage Orders");
  else if (codes.has("orders.read")) labels.push("View Orders");
  if (codes.has("procurement.manage")) labels.push("Procurement");
  if (codes.has("inventory.manage")) labels.push("Warehouse");
  if (codes.has("logistics.manage")) labels.push("Dispatch Console");
  if (codes.has("deliveries.update")) labels.push("Driver Deliveries");
  if (codes.has("pricing.manage")) labels.push("Pricing");
  if (codes.has("finance.manage")) labels.push("Finance & Billing");
  else if (codes.has("finance.read")) labels.push("View Finance");
  if (codes.has("reports.read")) labels.push("Reports");
  return labels;
}

interface CreateUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateUserDialog({ open, onOpenChange }: CreateUserDialogProps) {
  const { user: currentActor } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const isActorSuperAdmin = Boolean(currentActor?.roles.includes("super_admin"));

  const [preset, setPreset] = React.useState<UserPreset>("employee");
  const [dispatchMode, setDispatchMode] = React.useState<DispatchMode>("driver");
  const [selectedRoleSlug, setSelectedRoleSlug] = React.useState<string>("operations_manager");

  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [mobile, setMobile] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [language, setLanguage] = React.useState<"en" | "hi">("en");
  const [department, setDepartment] = React.useState("");
  const [designation, setDesignation] = React.useState("");
  const [linkedCustomerId, setLinkedCustomerId] = React.useState<string>("");
  const [linkedFarmerId, setLinkedFarmerId] = React.useState<string>("");
  const [linkedEmployeeId, setLinkedEmployeeId] = React.useState<string>("");
  const [error, setError] = React.useState<string | null>(null);

  const limitsQuery = useQuery({
    queryKey: ["admin-users-limits"],
    queryFn: usersService.getLimits,
    enabled: open,
  });

  const rolesQuery = useQuery({
    queryKey: ["admin-roles"],
    queryFn: rolesService.listRoles,
    enabled: open,
  });

  const customersQuery = useQuery({
    queryKey: ["admin-customers-unlinked"],
    queryFn: async () => {
      const res = await customersService.list({ status: "active", page: 1, page_size: 100 });
      return res.data.filter((c) => !c.linked_user_id);
    },
    enabled: open && preset === "customer",
  });

  const farmersQuery = useQuery({
    queryKey: ["admin-farmers-unlinked"],
    queryFn: async () => {
      const res = await farmersService.list({ status: "active", page: 1, page_size: 100 });
      return res.data.filter((f) => !f.linked_user_id);
    },
    enabled: open && preset === "farmer",
  });

  const employeesQuery = useQuery({
    queryKey: ["employees", "unlinked-active"],
    queryFn: () => employeesService.list({ status: "active", unlinked_only: true }),
    enabled: open && (preset === "super_admin" || preset === "employee" || preset === "dispatch"),
  });

  const availableEmployees = React.useMemo(() => {
    const all = employeesQuery.data ?? [];
    if (preset === "super_admin") return all.filter((e) => e.employee_type === "partner");
    if (preset === "dispatch" && dispatchMode === "driver") {
      return all.filter((e) => e.employee_type === "driver" || e.employee_type === "staff");
    }
    return all;
  }, [employeesQuery.data, preset, dispatchMode]);

  const roles = React.useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const employeeRoles = React.useMemo(
    () =>
      roles.filter(
        (r) => r.is_active && r.category === "internal_staff" && r.slug !== "super_admin",
      ),
    [roles],
  );

  const roleBySlug = React.useMemo(() => {
    const map = new Map<string, RoleItem>();
    for (const r of roles) map.set(r.slug, r);
    return map;
  }, [roles]);

  const limits = limitsQuery.data;
  const superAdminFull = limits ? limits.remaining_super_admin_slots <= 0 : false;
  const canCreateSuperAdmin = isActorSuperAdmin && !superAdminFull;

  const resetForm = React.useCallback(() => {
    setPreset("employee");
    setDispatchMode("driver");
    setSelectedRoleSlug("operations_manager");
    setFullName("");
    setEmail("");
    setMobile("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setLanguage("en");
    setDepartment("");
    setDesignation("");
    setLinkedCustomerId("");
    setLinkedFarmerId("");
    setLinkedEmployeeId("");
    setError(null);
  }, []);

  React.useEffect(() => {
    if (!open) {
      resetForm();
    }
  }, [open, resetForm]);

  const handleSelectPreset = (next: UserPreset) => {
    setError(null);
    setPreset(next);
    if (next === "farmer") {
      setLanguage("hi");
    } else if (language === "hi") {
      setLanguage("en");
    }
    if (next === "employee" && !roleBySlug.has(selectedRoleSlug)) {
      setSelectedRoleSlug(employeeRoles[0]?.slug ?? "operations_manager");
    }
    if (next !== "customer") setLinkedCustomerId("");
    if (next !== "farmer") setLinkedFarmerId("");
    if (next !== "super_admin" && next !== "employee" && next !== "dispatch") {
      setLinkedEmployeeId("");
    } else {
      setLinkedEmployeeId("");
    }
  };

  const handleSelectEmployee = (value: string) => {
    setLinkedEmployeeId(value);
    const emp = availableEmployees.find((e) => e.id === value);
    if (emp) {
      setFullName(emp.full_name);
      setMobile(emp.mobile_number);
      setEmail(emp.email ?? "");
      if (emp.department) setDepartment(emp.department);
      if (emp.designation) setDesignation(emp.designation);
    }
  };

  const handleSelectCustomer = (value: string) => {
    setLinkedCustomerId(value);
    if (value) {
      const cust = (customersQuery.data ?? []).find((c) => c.id === value);
      if (cust) {
        setFullName(cust.contact_person_name);
        setMobile(cust.mobile_number);
        setEmail(cust.email ?? "");
      }
    }
  };

  const handleSelectFarmer = (value: string) => {
    setLinkedFarmerId(value);
    if (value) {
      const farmer = (farmersQuery.data ?? []).find((f) => f.id === value);
      if (farmer) {
        setFullName(farmer.full_name);
        setMobile(farmer.mobile_number);
        setLanguage(farmer.preferred_language);
      }
    }
  };

  const resolvedRole = React.useMemo(() => {
    if (preset === "super_admin") return roleBySlug.get("super_admin");
    if (preset === "customer") return roleBySlug.get("customer");
    if (preset === "farmer") return roleBySlug.get("farmer");
    if (preset === "dispatch") {
      return dispatchMode === "driver"
        ? roleBySlug.get("driver")
        : roleBySlug.get("logistics_manager");
    }
    return roleBySlug.get(selectedRoleSlug) ?? employeeRoles[0];
  }, [preset, dispatchMode, selectedRoleSlug, roleBySlug, employeeRoles]);

  const resolvedCategory: CreateUserPayload["account_category"] = React.useMemo(() => {
    if (preset === "super_admin") return "platform_admin";
    if (preset === "customer") return "customer";
    if (preset === "farmer") return "farmer";
    if (preset === "dispatch") return dispatchMode === "driver" ? "driver" : "internal_staff";
    return "internal_staff";
  }, [preset, dispatchMode]);

  const createMutation = useMutation({
    mutationFn: (payload: CreateUserPayload) => usersService.create(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-users-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-users-limits"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-customers"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-customers-unlinked"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-farmers"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-farmers-unlinked"] });
      void queryClient.invalidateQueries({ queryKey: ["employees"] });
      notify({
        title: "User created",
        description: `${created.full_name} can now sign in with the assigned role.`,
        variant: "success",
      });
      onOpenChange(false);
    },
    onError: (err: Error) => {
      setError(err.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (preset === "super_admin" && !canCreateSuperAdmin) {
      setError(
        superAdminFull
          ? "Maximum of 3 Super Admin accounts are allowed."
          : "Only a Super Admin can create another Super Admin account.",
      );
      return;
    }

    if (
      (preset === "super_admin" || preset === "employee" || preset === "dispatch") &&
      !linkedEmployeeId
    ) {
      setError(
        preset === "super_admin"
          ? "Select an unlinked Partner record from Employees before creating a Super Admin."
          : "Select an unlinked Employee record before creating a login account.",
      );
      return;
    }
    if (preset === "customer" && !linkedCustomerId) {
      setError("Select an existing customer from the master list before creating a login.");
      return;
    }
    if (preset === "farmer" && !linkedFarmerId) {
      setError("Select an existing farmer from the master list before creating a login.");
      return;
    }

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const trimmedMobile = mobile.trim();

    if (trimmedName.length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }
    if (!trimmedEmail && !trimmedMobile) {
      setError("Enter at least an email address or a mobile number.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError("Password must include at least one letter and one number.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!resolvedRole) {
      setError("Selected role is not available. Please refresh and try again.");
      return;
    }

    createMutation.mutate({
      full_name: trimmedName,
      email: trimmedEmail || undefined,
      mobile_number: trimmedMobile || undefined,
      password,
      account_category: resolvedCategory,
      preferred_language: language,
      role_ids: [resolvedRole.id],
      department: preset === "employee" && department.trim() ? department.trim() : undefined,
      designation:
        (preset === "employee" || preset === "dispatch") && designation.trim()
          ? designation.trim()
          : undefined,
      linked_customer_id: preset === "customer" ? linkedCustomerId || undefined : undefined,
      linked_farmer_id: preset === "farmer" ? linkedFarmerId || undefined : undefined,
      linked_employee_id:
        preset === "super_admin" || preset === "employee" || preset === "dispatch"
          ? linkedEmployeeId || undefined
          : undefined,
      scopes:
        resolvedCategory === "platform_admin" || resolvedCategory === "internal_staff"
          ? [{ scope_type: "company", scope_id: "*" }]
          : [],
    });
  };

  const roleCapabilitySummary = summarizeRolePermissions(resolvedRole);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="max-w-2xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
      >
        <DialogHeader className="border-b border-border px-6 py-4 pr-12">
          <DialogTitle className="flex items-center gap-2 text-[17px] font-extrabold text-foreground">
            <UserPlus className="h-4 w-4 text-primary" />
            Create User
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Choose an account type and assign login credentials immediately.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[70vh] overflow-y-auto px-6 py-5">
          <form id={CREATE_USER_FORM_ID} onSubmit={handleSubmit} className="space-y-5" noValidate>
            {/* Account Type Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Account Type</span>
                {limits ? (
                  <StatusBadge
                    variant={superAdminFull ? "warning" : "neutral"}
                    className="tabular-nums"
                  >
                    Super Admins: {limits.super_admin_count} / {limits.max_super_admins}
                  </StatusBadge>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                {PRESET_CARDS.map((card) => {
                  const Icon = card.icon;
                  const active = preset === card.key;
                  const disabled = card.key === "super_admin" && !canCreateSuperAdmin;
                  return (
                    <button
                      key={card.key}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleSelectPreset(card.key)}
                      title={
                        disabled
                          ? superAdminFull
                            ? "Maximum of 3 Super Admin accounts reached"
                            : "Only a Super Admin can create another Super Admin"
                          : card.subtitle
                      }
                      className={cn(
                        "flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-all",
                        active
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "border-border bg-background hover:border-primary/40 hover:bg-muted/40",
                        disabled && "cursor-not-allowed opacity-50 hover:border-border hover:bg-background",
                      )}
                    >
                      <div
                        className={cn(
                          "flex h-7 w-7 items-center justify-center rounded-lg",
                          active
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <span className="text-xs font-bold text-foreground">{card.label}</span>
                      <span className="line-clamp-2 text-[10.5px] leading-snug text-muted-foreground">
                        {card.key === "super_admin" && limits
                          ? superAdminFull
                            ? "Limit reached (3/3)"
                            : `${limits.remaining_super_admin_slots} slot${limits.remaining_super_admin_slots === 1 ? "" : "s"} left`
                          : card.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Type-specific options */}
            {preset === "super_admin" ? (
              <div className="space-y-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-foreground">
                <div>
                  <p className="font-semibold">Platform Super Admin (Partner Only — MFA enforced)</p>
                  <p className="mt-0.5 text-muted-foreground">
                    Super Admin accounts can only be created from an unlinked{" "}
                    <strong>Partner</strong> record in Employees (max{" "}
                    {limits?.max_super_admins ?? 3}).
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-foreground">
                      Select Partner Record <span className="text-destructive">*</span>
                    </label>
                    <Link
                      href="/admin/employees"
                      onClick={() => onOpenChange(false)}
                      className="text-[11px] font-semibold text-primary hover:underline"
                    >
                      + Add Partner first
                    </Link>
                  </div>
                  <Select value={linkedEmployeeId} onValueChange={handleSelectEmployee}>
                    <SelectTrigger className="w-full bg-background">
                      <SelectValue placeholder="Select an unlinked partner (required)" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableEmployees.length === 0 ? (
                        <SelectItem value="__empty" disabled>
                          No unlinked partner records available
                        </SelectItem>
                      ) : (
                        availableEmployees.map((emp) => (
                          <SelectItem key={emp.id} value={emp.id}>
                            {emp.full_name} ({emp.employee_code})
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : null}

            {preset === "employee" || preset === "dispatch" ? (
              <div className="space-y-1.5 rounded-xl border border-border bg-muted/25 p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-foreground">
                    Link {preset === "dispatch" && dispatchMode === "driver" ? "Driver" : "Employee"}{" "}
                    Record <span className="text-destructive">*</span>
                  </label>
                  <Link
                    href="/admin/employees"
                    onClick={() => onOpenChange(false)}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    + Add {preset === "dispatch" && dispatchMode === "driver" ? "Driver" : "Employee"} first
                  </Link>
                </div>
                <Select value={linkedEmployeeId} onValueChange={handleSelectEmployee}>
                  <SelectTrigger className="w-full bg-background">
                    <SelectValue placeholder="Select an unlinked employee (required)" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableEmployees.length === 0 ? (
                      <SelectItem value="__empty" disabled>
                        No unlinked employee records available
                      </SelectItem>
                    ) : (
                      availableEmployees.map((emp) => (
                        <SelectItem key={emp.id} value={emp.id}>
                          {emp.full_name} — {emp.employee_type} ({emp.employee_code})
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Every Employee and Driver login must be linked to an active hired record in Employees.
                </p>
              </div>
            ) : null}

            {preset === "employee" ? (
              <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-1">
                    <label className="text-xs font-semibold text-foreground">Employee Role</label>
                    <Select value={selectedRoleSlug} onValueChange={setSelectedRoleSlug}>
                      <SelectTrigger className="w-full bg-background">
                        <SelectValue placeholder="Select role" />
                      </SelectTrigger>
                      <SelectContent>
                        {employeeRoles.map((r) => (
                          <SelectItem key={r.id} value={r.slug}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cu-dept" className="text-xs font-semibold text-foreground">
                      Department
                    </label>
                    <Input
                      id="cu-dept"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Operations"
                      className="bg-background"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cu-desig" className="text-xs font-semibold text-foreground">
                      Designation
                    </label>
                    <Input
                      id="cu-desig"
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      placeholder="Operations Executive"
                      className="bg-background"
                    />
                  </div>
                </div>

                {roleCapabilitySummary.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                      Access:
                    </span>
                    {roleCapabilitySummary.map((cap) => (
                      <StatusBadge key={cap} variant="default" className="text-[11px]">
                        {cap}
                      </StatusBadge>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {preset === "dispatch" ? (
              <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">Dispatch Access</span>
                  <div className="inline-flex items-center gap-1 rounded-lg bg-background p-1 ring-1 ring-border">
                    <button
                      type="button"
                      onClick={() => setDispatchMode("driver")}
                      className={cn(
                        "rounded-md px-3 py-1 text-xs font-semibold transition-all",
                        dispatchMode === "driver"
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Delivery Driver
                    </button>
                    <button
                      type="button"
                      onClick={() => setDispatchMode("manager")}
                      className={cn(
                        "rounded-md px-3 py-1 text-xs font-semibold transition-all",
                        dispatchMode === "manager"
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Dispatch Manager
                    </button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {dispatchMode === "driver"
                    ? "Uses the Driver Portal (/driver) to view assigned routes and update delivery stops. Appears automatically in the Dispatch route driver dropdown."
                    : "Uses the Admin Dispatch Console (/admin/operations) to create routes, assign drivers, and manage deliveries."}
                </p>
              </div>
            ) : null}

            {preset === "customer" ? (
              <div className="space-y-1.5 rounded-xl border border-border bg-muted/25 p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-foreground">
                    Link Customer Profile <span className="text-destructive">*</span>
                  </label>
                  <Link
                    href="/admin/customers"
                    onClick={() => onOpenChange(false)}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    + Add Customer first
                  </Link>
                </div>
                <Select value={linkedCustomerId} onValueChange={handleSelectCustomer}>
                  <SelectTrigger className="w-full bg-background">
                    <SelectValue placeholder="Select an unlinked customer (required)" />
                  </SelectTrigger>
                  <SelectContent>
                    {(customersQuery.data ?? []).length === 0 ? (
                      <SelectItem value="__empty" disabled>
                        No unlinked customers available
                      </SelectItem>
                    ) : (
                      (customersQuery.data ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.business_name} — {c.contact_person_name} ({c.customer_code})
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Every Customer login must be linked to an existing customer master record.
                </p>
              </div>
            ) : null}

            {preset === "farmer" ? (
              <div className="space-y-1.5 rounded-xl border border-border bg-muted/25 p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-foreground">
                    Link Farmer Profile <span className="text-destructive">*</span>
                  </label>
                  <Link
                    href="/admin/farmers"
                    onClick={() => onOpenChange(false)}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    + Add Farmer first
                  </Link>
                </div>
                <Select value={linkedFarmerId} onValueChange={handleSelectFarmer}>
                  <SelectTrigger className="w-full bg-background">
                    <SelectValue placeholder="Select an unlinked farmer (required)" />
                  </SelectTrigger>
                  <SelectContent>
                    {(farmersQuery.data ?? []).length === 0 ? (
                      <SelectItem value="__empty" disabled>
                        No unlinked farmers available
                      </SelectItem>
                    ) : (
                      (farmersQuery.data ?? []).map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.full_name} — {f.village} ({f.farmer_code})
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Every Farmer login must be linked to an existing farmer master record.
                </p>
              </div>
            ) : null}

            {/* Core Identity & Credentials */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="cu-name" className="text-xs font-semibold text-foreground">
                  Full Name <span className="text-destructive">*</span>
                </label>
                <Input
                  id="cu-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter full name"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cu-lang" className="text-xs font-semibold text-foreground">
                  Preferred Language
                </label>
                <Select value={language} onValueChange={(v) => setLanguage(v as "en" | "hi")}>
                  <SelectTrigger id="cu-lang" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="hi">Hindi (हिन्दी)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cu-email" className="text-xs font-semibold text-foreground">
                  Email Address
                </label>
                <Input
                  id="cu-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cu-mobile" className="text-xs font-semibold text-foreground">
                  Mobile Number
                </label>
                <Input
                  id="cu-mobile"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="+919876543210"
                  className="tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cu-password" className="text-xs font-semibold text-foreground">
                  Temporary Password <span className="text-destructive">*</span>
                </label>
                <div className="relative">
                  <Input
                    id="cu-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, letter & number"
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cu-confirm" className="text-xs font-semibold text-foreground">
                  Confirm Password <span className="text-destructive">*</span>
                </label>
                <Input
                  id="cu-confirm"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                />
              </div>
            </div>

            {error ? (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </form>
        </div>

        <DialogFooter className="border-t border-border bg-muted/40 px-6 py-3.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={createMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={CREATE_USER_FORM_ID}
            disabled={createMutation.isPending || (preset === "super_admin" && !canCreateSuperAdmin)}
          >
            {createMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating...
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                Create User
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
