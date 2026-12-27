"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link2,
  Pencil,
  Plus,
  Shield,
  Trash2,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { KpiCard } from "@/components/shared/kpi-card";
import { Pagination, paginateRows } from "@/components/shared/pagination";
import { RouteGuard } from "@/components/shared/route-guard";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { employeesService } from "@/services/employees.service";
import type { Employee, EmployeeType } from "@/types/employee";

type TypeTab = "all" | EmployeeType;

function formatLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function EmployeesContent() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission("users.create");

  const [typeTab, setTypeTab] = React.useState<TypeTab>("all");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const pageSize = 15;

  const [addOpen, setAddOpen] = React.useState(false);
  const [editingEmployee, setEditingEmployee] = React.useState<Employee | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Employee | null>(null);
  const [linkTarget, setLinkTarget] = React.useState<Employee | null>(null);
  const [selectedUserId, setSelectedUserId] = React.useState("");
  const [linkError, setLinkError] = React.useState<string | null>(null);

  // Add / Edit Employee form state
  const [fullName, setFullName] = React.useState("");
  const [mobile, setMobile] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [empType, setEmpType] = React.useState<EmployeeType>("staff");
  const [empStatus, setEmpStatus] = React.useState<"active" | "inactive" | "exited">("active");
  const [designation, setDesignation] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [joiningDate, setJoiningDate] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);

  const summaryQ = useQuery({
    queryKey: ["employees", "summary"],
    queryFn: employeesService.getSummary,
  });

  const listQ = useQuery({
    queryKey: ["employees", "list"],
    queryFn: () => employeesService.list(),
  });

  const unlinkedUsersQ = useQuery({
    queryKey: ["employees", "unlinked-users"],
    queryFn: employeesService.listUnlinkedUsers,
    enabled: linkTarget !== null,
  });

  const resetAddForm = () => {
    setEditingEmployee(null);
    setFullName("");
    setMobile("");
    setEmail("");
    setEmpType("staff");
    setEmpStatus("active");
    setDesignation("");
    setDepartment("");
    setJoiningDate("");
    setNotes("");
    setFormError(null);
  };

  const openEditModal = (emp: Employee) => {
    setEditingEmployee(emp);
    setFullName(emp.full_name);
    setMobile(emp.mobile_number);
    setEmail(emp.email ?? "");
    setEmpType(emp.employee_type);
    setEmpStatus(emp.status);
    setDesignation(emp.designation ?? "");
    setDepartment(emp.department ?? "");
    setJoiningDate(emp.joining_date ?? "");
    setNotes(emp.notes ?? "");
    setFormError(null);
    setAddOpen(true);
  };

  const createMut = useMutation({
    mutationFn: () =>
      editingEmployee
        ? employeesService.update(editingEmployee.id, {
            full_name: fullName.trim(),
            mobile_number: mobile.trim(),
            email: email.trim() || null,
            employee_type: empType,
            status: empStatus,
            designation: designation.trim() || null,
            department: department.trim() || null,
            joining_date: joiningDate || null,
            notes: notes.trim() || null,
          })
        : employeesService.create({
            full_name: fullName.trim(),
            mobile_number: mobile.trim(),
            email: email.trim() || null,
            employee_type: empType,
            designation: designation.trim() || null,
            department: department.trim() || null,
            joining_date: joiningDate || null,
            notes: notes.trim() || null,
          }),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: ["employees"] });
      setAddOpen(false);
      resetAddForm();
      notify({
        title: editingEmployee
          ? `${saved.full_name} updated (${saved.employee_code})`
          : `${saved.full_name} added (${saved.employee_code})`,
        variant: "success",
      });
    },
    onError: (err: Error) => {
      setFormError(err.message);
      notify({
        title: editingEmployee ? "Failed to update employee" : "Failed to add employee",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => employeesService.remove(id),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["employees"] });
      setDeleteTarget(null);
      notify({ title: res.message, variant: "success" });
    },
    onError: (err: Error) => {
      notify({
        title: "Could not delete employee",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const linkMut = useMutation({
    mutationFn: () =>
      employeesService.linkExistingUser(linkTarget!.id, selectedUserId),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: ["employees"] });
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
      setLinkTarget(null);
      setSelectedUserId("");
      setLinkError(null);
      notify({
        title: "Existing account linked",
        description: `${updated.linked_user_name ?? "User"} linked to ${updated.employee_code} with zero data loss.`,
        variant: "success",
      });
    },
    onError: (err: Error) => {
      setLinkError(err.message);
      notify({
        title: "Could not link account",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const q = search.trim().toLowerCase();
  const filtered = React.useMemo(() => {
    return (listQ.data ?? []).filter((e) => {
      if (typeTab !== "all" && e.employee_type !== typeTab) return false;
      if (!q) return true;
      return (
        e.full_name.toLowerCase().includes(q) ||
        e.employee_code.toLowerCase().includes(q) ||
        e.mobile_number.toLowerCase().includes(q) ||
        (e.email ?? "").toLowerCase().includes(q)
      );
    });
  }, [listQ.data, typeTab, q]);

  React.useEffect(() => {
    setPage(1);
  }, [typeTab, search]);

  const pager = paginateRows(filtered, page, pageSize);
  const summary = summaryQ.data;

  // Filter unlinked users matching the selected employee's type (partners can link platform_admin)
  const compatibleUnlinkedUsers = React.useMemo(() => {
    const all = unlinkedUsersQ.data ?? [];
    if (!linkTarget) return [];
    if (linkTarget.employee_type === "partner") return all;
    return all.filter((u) => u.account_category !== "platform_admin");
  }, [unlinkedUsersQ.data, linkTarget]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !mobile.trim()) {
      setFormError("Full name and mobile number are required.");
      return;
    }
    setFormError(null);
    createMut.mutate();
  };

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
            Employees &amp; Partners
          </h1>
          <p className="text-xs text-muted-foreground">
            Add partners, staff, and drivers here first before creating or linking their login accounts.
          </p>
        </div>
        {canCreate ? (
          <Button
            type="button"
            onClick={() => {
              resetAddForm();
              setAddOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Employee / Partner
          </Button>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Active"
          value={summary ? String(summary.active) : "—"}
          icon={Users}
          variant="hero"
        />
        <KpiCard
          label="Partners (Max 3 SA)"
          value={summary ? String(summary.partners) : "—"}
          icon={Shield}
          theme="amber"
        />
        <KpiCard
          label="Staff & Drivers"
          value={summary ? String(summary.staff + summary.drivers) : "—"}
          icon={UserCog}
          theme="teal"
        />
        <KpiCard
          label="Unlinked Profiles"
          value={summary ? String(summary.unlinked) : "—"}
          icon={UserCheck}
          theme="green"
        />
      </div>

      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-1 rounded-xl bg-muted/60 p-1">
            {(["all", "partner", "staff", "driver"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setTypeTab(tab)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                  typeTab === tab
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab === "all" ? "All" : formatLabel(tab)}
              </button>
            ))}
          </div>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search name, code, mobile..."
            className="w-64"
          />
        </div>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3">Code</th>
                  <th className="whitespace-nowrap px-4 py-3">Name</th>
                  <th className="whitespace-nowrap px-4 py-3">Type</th>
                  <th className="whitespace-nowrap px-4 py-3">Mobile</th>
                  <th className="whitespace-nowrap px-4 py-3">Designation</th>
                  <th className="whitespace-nowrap px-4 py-3">Login Account</th>
                  <th className="whitespace-nowrap px-4 py-3">Status</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pager.items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
                    >
                      No employees yet. Add your <strong>3 Partner</strong> records first so you can link your existing Super Admin login safely.
                    </td>
                  </tr>
                ) : (
                  pager.items.map((emp) => (
                    <tr key={emp.id} className="hover:bg-muted/30">
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-muted-foreground">
                        {emp.employee_code}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-medium text-foreground">
                        {emp.full_name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <StatusBadge
                          variant={
                            emp.employee_type === "partner"
                              ? "warning"
                              : emp.employee_type === "driver"
                                ? "default"
                                : "neutral"
                          }
                        >
                          {formatLabel(emp.employee_type)}
                        </StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-foreground">
                        {emp.mobile_number}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                        {emp.designation ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        {emp.linked_user_id ? (
                          <StatusBadge variant="success">
                            Linked ({emp.linked_user_email ?? emp.linked_user_name})
                          </StatusBadge>
                        ) : (
                          <StatusBadge variant="neutral">Not Linked</StatusBadge>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <StatusBadge
                          variant={
                            emp.status === "active"
                              ? "success"
                              : emp.status === "exited"
                                ? "destructive"
                                : "warning"
                          }
                        >
                          {formatLabel(emp.status)}
                        </StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        {canCreate ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {!emp.linked_user_id && emp.status === "active" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setLinkTarget(emp);
                                  setSelectedUserId("");
                                  setLinkError(null);
                                }}
                              >
                                <Link2 className="h-3.5 w-3.5" />
                                Link Existing User
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              title="Edit employee"
                              onClick={() => openEditModal(emp)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              title={
                                emp.linked_user_id
                                  ? "Cannot delete a linked employee"
                                  : "Delete employee"
                              }
                              disabled={Boolean(emp.linked_user_id)}
                              className="text-destructive hover:text-destructive"
                              onClick={() => setDeleteTarget(emp)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-border bg-muted/40 px-5 py-3">
            <Pagination
              page={pager.page}
              totalPages={pager.totalPages}
              pageSize={pageSize}
              totalItems={pager.totalItems}
              onPageChange={setPage}
            />
          </div>
        </CardContent>
      </Card>

      {/* Add / Edit Employee / Partner Dialog */}
      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) resetAddForm();
        }}
      >
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>
              {editingEmployee
                ? `Edit Employee (${editingEmployee.employee_code})`
                : "Add Employee / Partner"}
            </DialogTitle>
            <DialogDescription>
              {editingEmployee
                ? "Update employee details, classification (Partner / Staff / Driver), or status."
                : "Create the master record first. Afterward, create a new login in Users or link an existing account."}
            </DialogDescription>
          </DialogHeader>
          <form id="add-employee-form" onSubmit={handleAddSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Full Name *</label>
                <Input
                  placeholder="Enter full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Mobile Number *</label>
                <Input
                  placeholder="+919876543210"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Employee Type</label>
                <Select
                  value={empType}
                  onValueChange={(v) => setEmpType(v as EmployeeType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="partner">Partner (Super Admin)</SelectItem>
                    <SelectItem value="staff">Staff / Employee</SelectItem>
                    <SelectItem value="driver">Driver</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Email (optional)</label>
                <Input
                  type="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Designation</label>
                <Input
                  placeholder="Co-Founder / Ops Manager"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Department</label>
                <Input
                  placeholder="Operations"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </div>
              <div className={editingEmployee ? "space-y-1.5" : "space-y-1.5 sm:col-span-2"}>
                <label className="text-xs font-semibold">Joining Date</label>
                <Input
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                />
              </div>
              {editingEmployee ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Status</label>
                  <Select
                    value={empStatus}
                    onValueChange={(v) => setEmpStatus(v as "active" | "inactive" | "exited")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                      <SelectItem value="exited">Exited</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Notes</label>
              <Input
                placeholder="Optional notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            {formError ? (
              <p role="alert" className="text-xs text-destructive">
                {formError}
              </p>
            ) : null}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-employee-form" disabled={createMut.isPending}>
              {createMut.isPending
                ? "Saving..."
                : editingEmployee
                  ? "Save Changes"
                  : "Save Record"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Delete Employee Record</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{" "}
              <strong>
                {deleteTarget?.full_name} ({deleteTarget?.employee_code})
              </strong>
              ? This action hides the record from the directory.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMut.isPending}
              onClick={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
            >
              {deleteMut.isPending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Link Existing User Dialog */}
      <Dialog
        open={linkTarget !== null}
        onOpenChange={(open) => {
          if (!open) setLinkTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Link Existing User Account</DialogTitle>
            <DialogDescription>
              Attach an already-created login account to{" "}
              <strong>
                {linkTarget?.full_name} ({linkTarget?.employee_code})
              </strong>
              . All passwords, MFA, roles, and history are preserved.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <label className="text-xs font-semibold">Select Unlinked Account *</label>
            <Select value={selectedUserId} onValueChange={setSelectedUserId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose existing login account" />
              </SelectTrigger>
              <SelectContent>
                {compatibleUnlinkedUsers.length === 0 ? (
                  <SelectItem value="__empty" disabled>
                    No unlinked compatible accounts found
                  </SelectItem>
                ) : (
                  compatibleUnlinkedUsers.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.full_name} ({u.email ?? u.mobile_number}) —{" "}
                      {formatLabel(u.account_category)}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            {linkError ? (
              <p role="alert" className="text-xs text-destructive">
                {linkError}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!selectedUserId || selectedUserId === "__empty" || linkMut.isPending}
              onClick={() => linkMut.mutate()}
            >
              {linkMut.isPending ? "Linking..." : "Link Account"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

export default function EmployeesPage() {
  return (
    <RouteGuard requiredPermissions={["users.read"]}>
      <EmployeesContent />
    </RouteGuard>
  );
}
