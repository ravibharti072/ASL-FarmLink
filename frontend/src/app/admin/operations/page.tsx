"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  MapPin,
  MoreVertical,
  Package,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Truck,
  XCircle,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { apiClient } from "@/services/api-client";
import { ordersService } from "@/services/orders.service";

interface DispatchSummary {
  routes_today: number;
  active_routes: number;
  stops_delivered_today: number;
  stops_pending_today: number;
}

interface DeliveryStop {
  id: string;
  order_id: string | null;
  stop_sequence: number;
  contact_name: string;
  contact_phone: string | null;
  address_snapshot: string;
  status: string;
  recipient_name: string | null;
  pod_notes: string | null;
  crates_dispatched: number;
  crates_returned: number;
  cod_expected_amount: string;
  cod_collected_amount: string;
}

interface DeliveryRoute {
  id: string;
  route_code: string;
  delivery_date: string;
  driver_user_id: string | null;
  driver_name: string;
  driver_phone: string | null;
  vehicle_number: string | null;
  status: string;
  notes: string | null;
  cancellation_reason: string | null;
  stops: DeliveryStop[];
}

interface DriverOption {
  id: string;
  full_name: string;
  mobile_number: string | null;
  email: string | null;
}

interface RouteLoadItem {
  product_id: string;
  product_code: string;
  product_name: string;
  hindi_name: string;
  unit: string;
  total_quantity: string;
  order_count: number;
}

interface RouteLoadSummary {
  route_id: string;
  route_code: string;
  total_orders: number;
  total_crates_dispatched: number;
  total_cod_expected: string;
  items: RouteLoadItem[];
}

interface DraftStop {
  order_id?: string;
  order_number?: string;
  customer_id?: string;
  contact_name: string;
  contact_phone: string;
  address_snapshot: string;
  crates_dispatched?: number;
  cod_expected_amount?: string;
}

type RouteTab = "active" | "planned" | "completed" | "all";

function routeBadgeVariant(status: string): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (status === "completed") return "success";
  if (status === "in_transit") return "warning";
  if (status === "dispatched") return "default";
  if (status === "cancelled") return "destructive";
  return "neutral";
}

function stopBadgeVariant(status: string): "default" | "success" | "warning" | "destructive" | "neutral" {
  if (status === "delivered") return "success";
  if (status === "out_for_delivery") return "warning";
  if (status === "failed") return "destructive";
  return "neutral";
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function printRouteSheet(route: DeliveryRoute) {
  const stopsRows =
    route.stops.length > 0
      ? route.stops
          .map(
            (stop) => `
        <tr>
          <td style="text-align:center;font-weight:600;">${escapeHtml(stop.stop_sequence)}</td>
          <td>
            <div style="font-weight:600;">${escapeHtml(stop.contact_name)}</div>
            ${
              stop.contact_phone
                ? `<div style="font-size:11px;color:#555;">${escapeHtml(stop.contact_phone)}</div>`
                : ""
            }
          </td>
          <td>${escapeHtml(stop.address_snapshot)}</td>
          <td style="text-align:center;white-space:nowrap;">${escapeHtml(stop.crates_dispatched)} / ${escapeHtml(stop.crates_returned)}</td>
          <td style="text-align:right;white-space:nowrap;">₹${escapeHtml(stop.cod_expected_amount)}</td>
          <td style="white-space:nowrap;">${escapeHtml(formatStatusLabel(stop.status))}</td>
          <td style="min-width:110px;height:42px;">${
            stop.recipient_name || stop.pod_notes
              ? `<div style="font-size:11px;">${escapeHtml(stop.recipient_name ?? "")} ${escapeHtml(stop.pod_notes ?? "")}</div>`
              : ""
          }</td>
        </tr>`,
          )
          .join("")
      : `<tr><td colspan="7" style="text-align:center;color:#666;padding:18px;">No delivery stops attached to this route.</td></tr>`;

  const deliveredCount = route.stops.filter((s) => s.status === "delivered").length;
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Route Sheet - ${escapeHtml(route.route_code)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #111827;
      margin: 0;
      padding: 0;
      font-size: 12px;
      line-height: 1.45;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f5132;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .brand { font-size: 18px; font-weight: 800; color: #0f5132; margin: 0; }
    .subtitle { font-size: 12px; color: #4b5563; margin: 2px 0 0; }
    .route-meta { text-align: right; }
    .route-code { font-size: 18px; font-weight: 800; margin: 0; }
    .badge {
      display: inline-block;
      margin-top: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid #d1d5db;
      font-size: 11px;
      font-weight: 600;
      color: #374151;
    }
    .info-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 16px;
    }
    .info-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #6b7280;
    }
    .info-value { font-size: 13px; font-weight: 600; margin-top: 2px; }
    .notes {
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 8px 12px;
      margin-bottom: 16px;
      font-size: 12px;
      color: #374151;
    }
    h2 { font-size: 13px; font-weight: 700; margin: 0 0 8px; text-transform: uppercase; letter-spacing: 0.04em; color: #374151; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
    th, td { border: 1px solid #d1d5db; padding: 8px; text-align: left; vertical-align: top; }
    th {
      background: #f3f4f6;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #374151;
    }
    .signatures {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      margin-top: 32px;
    }
    .sig-box {
      border-top: 1px solid #9ca3af;
      padding-top: 6px;
      font-size: 11px;
      color: #4b5563;
    }
    .footer {
      margin-top: 20px;
      font-size: 10px;
      color: #9ca3af;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <p class="brand">ASL FarmLink</p>
      <p class="subtitle">Aerostate Lab &middot; Dispatch Route Sheet</p>
    </div>
    <div class="route-meta">
      <p class="route-code">${escapeHtml(route.route_code)}</p>
      <span class="badge">${escapeHtml(formatStatusLabel(route.status))}</span>
    </div>
  </div>

  <div class="info-grid">
    <div>
      <div class="info-label">Driver</div>
      <div class="info-value">${escapeHtml(route.driver_name)}</div>
    </div>
    <div>
      <div class="info-label">Driver Phone</div>
      <div class="info-value">${escapeHtml(route.driver_phone ?? "—")}</div>
    </div>
    <div>
      <div class="info-label">Vehicle</div>
      <div class="info-value">${escapeHtml(route.vehicle_number ?? "Unassigned")}</div>
    </div>
    <div>
      <div class="info-label">Delivery Date</div>
      <div class="info-value">${escapeHtml(route.delivery_date)}</div>
    </div>
  </div>

  ${
    route.notes
      ? `<div class="notes"><strong>Route Notes:</strong> ${escapeHtml(route.notes)}</div>`
      : ""
  }

  <h2>Delivery Stops (${escapeHtml(deliveredCount)}/${escapeHtml(route.stops.length)} Completed)</h2>
  <table>
    <thead>
      <tr>
        <th style="width:36px;text-align:center;">#</th>
        <th style="width:155px;">Recipient / Phone</th>
        <th>Delivery Address</th>
        <th style="width:78px;text-align:center;">Crates</th>
        <th style="width:82px;text-align:right;">COD Due</th>
        <th style="width:92px;">Status</th>
        <th style="width:115px;">Signature / POD</th>
      </tr>
    </thead>
    <tbody>
      ${stopsRows}
    </tbody>
  </table>

  <div class="signatures">
    <div class="sig-box">Dispatched By (Warehouse Staff)</div>
    <div class="sig-box">Driver Signature &amp; Time</div>
  </div>

  <div class="footer">
    <span>Route: ${escapeHtml(route.route_code)}</span>
    <span>Printed: ${escapeHtml(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))}</span>
  </div>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  }, 150);
}

function printLoadSheet(summary: RouteLoadSummary, route: DeliveryRoute) {
  const rows =
    summary.items.length > 0
      ? summary.items
          .map(
            (item, idx) => `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td style="font-weight:600;">${escapeHtml(item.product_code)}</td>
          <td>${escapeHtml(item.product_name)} ${item.hindi_name ? `(${escapeHtml(item.hindi_name)})` : ""}</td>
          <td style="text-align:right;font-weight:700;">${escapeHtml(item.total_quantity)} ${escapeHtml(item.unit)}</td>
          <td style="text-align:center;">${escapeHtml(item.order_count)}</td>
        </tr>`,
          )
          .join("")
      : `<tr><td colspan="5" style="text-align:center;color:#666;padding:18px;">No linked order items on this route.</td></tr>`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Load Summary - ${escapeHtml(route.route_code)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #111827; margin: 0; font-size: 12px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f5132; padding-bottom: 10px; margin-bottom: 14px; }
    .brand { font-size: 18px; font-weight: 800; color: #0f5132; margin: 0; }
    .sub { font-size: 12px; color: #4b5563; margin: 2px 0 0; }
    .meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px; margin-bottom: 14px; }
    .label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #6b7280; }
    .val { font-size: 13px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #d1d5db; padding: 8px; text-align: left; }
    th { background: #f3f4f6; font-size: 10px; font-weight: 700; text-transform: uppercase; color: #374151; }
  </style>
</head>
<body>
  <div class="header">
    <div><p class="brand">ASL FarmLink</p><p class="sub">Vehicle Load Summary &middot; ${escapeHtml(route.route_code)}</p></div>
    <div style="text-align:right;"><div style="font-size:15px;font-weight:800;">${escapeHtml(route.vehicle_number ?? "Unassigned")}</div><div class="sub">${escapeHtml(route.driver_name)} &middot; ${escapeHtml(route.delivery_date)}</div></div>
  </div>
  <div class="meta">
    <div><div class="label">Linked Orders</div><div class="val">${escapeHtml(summary.total_orders)}</div></div>
    <div><div class="label">Total Products</div><div class="val">${escapeHtml(summary.items.length)}</div></div>
    <div><div class="label">Crates Dispatched</div><div class="val">${escapeHtml(summary.total_crates_dispatched)}</div></div>
    <div><div class="label">COD Expected</div><div class="val">₹${escapeHtml(summary.total_cod_expected)}</div></div>
  </div>
  <table>
    <thead>
      <tr><th style="width:36px;text-align:center;">#</th><th style="width:110px;">Code</th><th>Product</th><th style="width:130px;text-align:right;">Total Qty</th><th style="width:70px;text-align:center;">Orders</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.parentNode?.removeChild(iframe), 1000);
  }, 150);
}

const CREATE_ROUTE_FORM_ID = "create-dispatch-route-modal-form";

function DispatchContent() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const { hasPermission } = useAuth();
  const canUpdateDeliveries = hasPermission("deliveries.update");
  const todayIst = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  const [createOpen, setCreateOpen] = React.useState(false);
  const [routeTab, setRouteTab] = React.useState<RouteTab>("active");
  const [routeSearch, setRouteSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [dateFilter, setDateFilter] = React.useState("");
  const [expandedRouteIds, setExpandedRouteIds] = React.useState<Record<string, boolean>>({});
  const [showStopSection, setShowStopSection] = React.useState(true);
  const [deliveryDate, setDeliveryDate] = React.useState(todayIst);
  const [driverUserId, setDriverUserId] = React.useState("");
  const [driverName, setDriverName] = React.useState("");
  const [driverPhone, setDriverPhone] = React.useState("");
  const [vehicleNumber, setVehicleNumber] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [draftStops, setDraftStops] = React.useState<DraftStop[]>([]);
  const [selectedOrderId, setSelectedOrderId] = React.useState("");
  const [loadingOrderStop, setLoadingOrderStop] = React.useState(false);
  const [contactName, setContactName] = React.useState("");
  const [contactPhone, setContactPhone] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);

  // Edit route, cancel route, load summary, add stop, deliver/fail stop dialogs
  const [editingRoute, setEditingRoute] = React.useState<DeliveryRoute | null>(null);
  const [editDate, setEditDate] = React.useState("");
  const [editDriverUserId, setEditDriverUserId] = React.useState("");
  const [editDriverName, setEditDriverName] = React.useState("");
  const [editDriverPhone, setEditDriverPhone] = React.useState("");
  const [editVehicle, setEditVehicle] = React.useState("");
  const [editNotes, setEditNotes] = React.useState("");

  const [cancellingRoute, setCancellingRoute] = React.useState<DeliveryRoute | null>(null);
  const [cancelReason, setCancelReason] = React.useState("");

  const [loadSummaryRoute, setLoadSummaryRoute] = React.useState<DeliveryRoute | null>(null);

  const [addingStopRoute, setAddingStopRoute] = React.useState<DeliveryRoute | null>(null);
  const [addStopOrderId, setAddStopOrderId] = React.useState("");
  const [addStopName, setAddStopName] = React.useState("");
  const [addStopPhone, setAddStopPhone] = React.useState("");
  const [addStopAddress, setAddStopAddress] = React.useState("");
  const [addStopCrates, setAddStopCrates] = React.useState("0");
  const [addStopCod, setAddStopCod] = React.useState("0.00");

  const [deliveringStop, setDeliveringStop] = React.useState<DeliveryStop | null>(null);
  const [podRecipient, setPodRecipient] = React.useState("");
  const [podNotes, setPodNotes] = React.useState("");
  const [podCratesReturned, setPodCratesReturned] = React.useState("0");
  const [podCodCollected, setPodCodCollected] = React.useState("0.00");

  const [failingStop, setFailingStop] = React.useState<DeliveryStop | null>(null);
  const [failReason, setFailReason] = React.useState("");

  const resetForm = () => {
    setDeliveryDate(todayIst());
    setDriverUserId("");
    setDriverName("");
    setDriverPhone("");
    setVehicleNumber("");
    setNotes("");
    setDraftStops([]);
    setSelectedOrderId("");
    setContactName("");
    setContactPhone("");
    setAddress("");
    setFormError(null);
    setShowStopSection(true);
  };

  const summaryQ = useQuery({
    queryKey: ["dispatch", "summary"],
    queryFn: () => apiClient.get<DispatchSummary>("/dispatch/summary"),
  });

  const routesQ = useQuery({
    queryKey: ["dispatch", "routes"],
    queryFn: () => apiClient.get<DeliveryRoute[]>("/dispatch/routes"),
  });

  const driversQ = useQuery({
    queryKey: ["dispatch", "drivers"],
    enabled: createOpen || Boolean(editingRoute),
    queryFn: () => apiClient.get<DriverOption[]>("/dispatch/drivers"),
  });

  const loadSummaryQ = useQuery({
    queryKey: ["dispatch", "load-summary", loadSummaryRoute?.id],
    enabled: Boolean(loadSummaryRoute),
    queryFn: () =>
      apiClient.get<RouteLoadSummary>(`/dispatch/routes/${loadSummaryRoute?.id}/load-summary`),
  });

  const readyOrdersQ = useQuery({
    queryKey: ["dispatch", "ready-orders"],
    enabled: createOpen || Boolean(addingStopRoute),
    queryFn: async () => {
      const res = await ordersService.listOrders({ page_size: 100 });
      return (res.data ?? []).filter((o) =>
        ["confirmed", "processing", "packed"].includes(o.status),
      );
    },
  });

  const handleAddOrderStop = async (orderId: string) => {
    if (!orderId) return;
    if (draftStops.some((s) => s.order_id === orderId)) {
      notify({
        variant: "destructive",
        title: "Order already added",
        description: "This order is already in the route stops list.",
      });
      return;
    }
    setLoadingOrderStop(true);
    setFormError(null);
    try {
      const detail = await ordersService.getOrder(orderId);
      setDraftStops((prev) => [
        ...prev,
        {
          order_id: detail.id,
          order_number: detail.order_number,
          customer_id: detail.customer_id,
          contact_name: detail.customer_name,
          contact_phone: detail.customer_mobile ?? "",
          address_snapshot: detail.delivery_address,
        },
      ]);
      setSelectedOrderId("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not load order details.");
    } finally {
      setLoadingOrderStop(false);
    }
  };

  const handleAddManualStop = () => {
    if (!contactName.trim() || !address.trim()) {
      setFormError("Provide both stop contact name and delivery address.");
      return;
    }
    setFormError(null);
    setDraftStops((prev) => [
      ...prev,
      {
        contact_name: contactName.trim(),
        contact_phone: contactPhone.trim(),
        address_snapshot: address.trim(),
      },
    ]);
    setContactName("");
    setContactPhone("");
    setAddress("");
  };

  const createRouteMut = useMutation({
    mutationFn: () => {
      const pendingManual: DraftStop[] =
        contactName.trim() && address.trim()
          ? [
              {
                contact_name: contactName.trim(),
                contact_phone: contactPhone.trim(),
                address_snapshot: address.trim(),
              },
            ]
          : [];
      const allStops = [...draftStops, ...pendingManual].map((s, idx) => ({
        order_id: s.order_id || undefined,
        customer_id: s.customer_id || undefined,
        stop_sequence: idx + 1,
        contact_name: s.contact_name,
        contact_phone: s.contact_phone || undefined,
        address_snapshot: s.address_snapshot,
      }));
      return apiClient.post<DeliveryRoute>("/dispatch/routes", {
        delivery_date: deliveryDate,
        driver_user_id: driverUserId || undefined,
        driver_name: driverName.trim(),
        driver_phone: driverPhone.trim() || undefined,
        vehicle_number: vehicleNumber.trim() || undefined,
        notes: notes.trim() || undefined,
        stops: allStops,
      });
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["dispatch"] });
      notify({
        variant: "success",
        title: "Dispatch route created",
        description: `${created.route_code} assigned to ${created.driver_name}`,
      });
      resetForm();
      setCreateOpen(false);
    },
    onError: (err: Error) => {
      setFormError(err.message);
      notify({
        variant: "destructive",
        title: "Failed to create route",
        description: err.message,
      });
    },
  });

  const routeStatusMut = useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: string; reason?: string }) =>
      apiClient.patch(`/dispatch/routes/${id}/status`, { status, reason }),
    onSuccess: (_res, vars) => {
      void qc.invalidateQueries({ queryKey: ["dispatch"] });
      setCancellingRoute(null);
      setCancelReason("");
      notify({
        variant: vars.status === "cancelled" ? "warning" : "success",
        title:
          vars.status === "dispatched"
            ? "Route dispatched"
            : vars.status === "cancelled"
              ? "Route cancelled"
              : "Route updated",
        description:
          vars.status === "dispatched"
            ? "WhatsApp alerts triggered for stops with phone numbers (if enabled)."
            : undefined,
      });
    },
    onError: (err: Error) =>
      notify({
        variant: "destructive",
        title: "Failed to update route status",
        description: err.message,
      }),
  });

  const editRouteMut = useMutation({
    mutationFn: () => {
      if (!editingRoute) throw new Error("No route selected.");
      return apiClient.patch(`/dispatch/routes/${editingRoute.id}`, {
        delivery_date: editDate,
        driver_user_id: editDriverUserId || undefined,
        driver_name: editDriverName.trim(),
        driver_phone: editDriverPhone.trim() || undefined,
        vehicle_number: editVehicle.trim() || undefined,
        notes: editNotes.trim() || undefined,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["dispatch"] });
      setEditingRoute(null);
      notify({ variant: "success", title: "Route updated" });
    },
    onError: (err: Error) =>
      notify({ variant: "destructive", title: "Failed to update route", description: err.message }),
  });

  const addStopMut = useMutation({
    mutationFn: async () => {
      if (!addingStopRoute) throw new Error("No route selected.");
      let orderId: string | undefined;
      let customerId: string | undefined;
      let name = addStopName.trim();
      let phone = addStopPhone.trim();
      let addr = addStopAddress.trim();
      if (addStopOrderId) {
        const detail = await ordersService.getOrder(addStopOrderId);
        orderId = detail.id;
        customerId = detail.customer_id;
        if (!name) name = detail.customer_name;
        if (!phone) phone = detail.customer_mobile ?? "";
        if (!addr) addr = detail.delivery_address;
      }
      return apiClient.post(`/dispatch/routes/${addingStopRoute.id}/stops`, {
        order_id: orderId,
        customer_id: customerId,
        contact_name: name,
        contact_phone: phone || undefined,
        address_snapshot: addr,
        crates_dispatched: Number(addStopCrates || 0),
        cod_expected_amount: addStopCod || "0.00",
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["dispatch"] });
      setAddingStopRoute(null);
      setAddStopOrderId("");
      setAddStopName("");
      setAddStopPhone("");
      setAddStopAddress("");
      setAddStopCrates("0");
      setAddStopCod("0.00");
      notify({ variant: "success", title: "Stop added to route" });
    },
    onError: (err: Error) =>
      notify({ variant: "destructive", title: "Failed to add stop", description: err.message }),
  });

  const removeStopMut = useMutation({
    mutationFn: ({ routeId, stopId }: { routeId: string; stopId: string }) =>
      apiClient.delete(`/dispatch/routes/${routeId}/stops/${stopId}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["dispatch"] });
      notify({ variant: "success", title: "Stop removed" });
    },
    onError: (err: Error) =>
      notify({ variant: "destructive", title: "Failed to remove stop", description: err.message }),
  });

  const stopStatusMut = useMutation({
    mutationFn: (payload: {
      id: string;
      status: string;
      recipient_name?: string;
      pod_notes?: string;
      crates_returned?: number;
      cod_collected_amount?: string;
    }) => {
      const { id, ...body } = payload;
      return apiClient.patch(`/dispatch/stops/${id}/status`, body);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["dispatch"] });
      setDeliveringStop(null);
      setFailingStop(null);
      setFailReason("");
      notify({ variant: "success", title: "Stop status updated" });
    },
    onError: (err: Error) =>
      notify({
        variant: "destructive",
        title: "Failed to update stop status",
        description: err.message,
      }),
  });

  const openEditRoute = (route: DeliveryRoute) => {
    setEditingRoute(route);
    setEditDate(route.delivery_date);
    setEditDriverUserId(route.driver_user_id ?? "");
    setEditDriverName(route.driver_name);
    setEditDriverPhone(route.driver_phone ?? "");
    setEditVehicle(route.vehicle_number ?? "");
    setEditNotes(route.notes ?? "");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveryDate) {
      setFormError("Delivery date is required.");
      return;
    }
    if (!driverName.trim()) {
      setFormError("Driver name is required.");
      return;
    }
    if ((contactName.trim() && !address.trim()) || (!contactName.trim() && address.trim())) {
      setFormError("Provide both stop contact name and delivery address, or leave both blank.");
      return;
    }
    setFormError(null);
    createRouteMut.mutate();
  };

  const allRoutes = React.useMemo(() => routesQ.data ?? [], [routesQ.data]);

  const normalizedRouteSearch = routeSearch.trim().toLowerCase();
  const filteredRoutes = React.useMemo(
    () =>
      allRoutes.filter((route) => {
        if (routeTab === "planned" && route.status !== "planned") return false;
        if (
          routeTab === "active" &&
          route.status !== "dispatched" &&
          route.status !== "in_transit" &&
          route.status !== "planned"
        ) {
          return false;
        }
        if (routeTab === "completed" && route.status !== "completed" && route.status !== "cancelled") {
          return false;
        }
        if (statusFilter && route.status !== statusFilter) return false;
        if (dateFilter && route.delivery_date !== dateFilter) return false;
        if (!normalizedRouteSearch) return true;
        return (
          route.route_code.toLowerCase().includes(normalizedRouteSearch) ||
          route.driver_name.toLowerCase().includes(normalizedRouteSearch) ||
          (route.vehicle_number ?? "").toLowerCase().includes(normalizedRouteSearch) ||
          (route.driver_phone ?? "").toLowerCase().includes(normalizedRouteSearch) ||
          route.stops.some(
            (s) =>
              s.contact_name.toLowerCase().includes(normalizedRouteSearch) ||
              s.address_snapshot.toLowerCase().includes(normalizedRouteSearch),
          )
        );
      }),
    [allRoutes, routeTab, statusFilter, dateFilter, normalizedRouteSearch],
  );

  const isRouteExpanded = (route: DeliveryRoute) => Boolean(expandedRouteIds[route.id]);

  const toggleRouteExpanded = (route: DeliveryRoute) => {
    setExpandedRouteIds((prev) => ({ ...prev, [route.id]: !prev[route.id] }));
  };

  const routeTabs: { key: RouteTab; label: string }[] = [
    { key: "active", label: "Open" },
    { key: "completed", label: "Completed" },
    { key: "all", label: "All Routes" },
  ];

  const [routePage, setRoutePage] = React.useState(1);
  const [routePageSize, setRoutePageSize] = React.useState(10);

  React.useEffect(() => {
    setRoutePage(1);
  }, [routeTab, statusFilter, dateFilter, normalizedRouteSearch]);

  const routePagination = React.useMemo(
    () => paginateRows(filteredRoutes, routePage, routePageSize),
    [filteredRoutes, routePage, routePageSize],
  );

  const hasRouteFilters = Boolean(normalizedRouteSearch || statusFilter || dateFilter);

  const handleExportCsv = () => {
    const header =
      "route_code,driver_name,driver_phone,vehicle_number,delivery_date,stops,delivered_stops,status";
    const rows = filteredRoutes.map((r) => {
      const delivered = r.stops.filter((s) => s.status === "delivered").length;
      return [
        csvCell(r.route_code),
        csvCell(r.driver_name),
        csvCell(r.driver_phone ?? ""),
        csvCell(r.vehicle_number ?? ""),
        csvCell(r.delivery_date),
        csvCell(r.stops.length),
        csvCell(delivered),
        csvCell(r.status),
      ].join(",");
    });
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dispatch-routes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Flat title row matching Warehouse / Procurement / Pricing */}
        <div className="flex min-h-[38px] flex-wrap items-center justify-between gap-3">
          <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
            Dispatch
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={filteredRoutes.length === 0}
              onClick={handleExportCsv}
            >
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create Dispatch Route
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Routes Today"
            value={summaryQ.data?.routes_today ?? 0}
            icon={Truck}
            variant="hero"
          />
          <KpiCard
            label="Active In-Transit"
            value={summaryQ.data?.active_routes ?? 0}
            icon={MapPin}
            theme="amber"
          />
          <KpiCard
            label="Delivered Today"
            value={summaryQ.data?.stops_delivered_today ?? 0}
            icon={CheckCircle2}
            theme="green"
          />
          <KpiCard
            label="Pending Stops"
            value={summaryQ.data?.stops_pending_today ?? 0}
            icon={Clock}
            theme="teal"
          />
        </div>

        <Dialog
          open={createOpen}
          onOpenChange={(nextOpen) => {
            if (!createRouteMut.isPending) {
              setCreateOpen(nextOpen);
              if (!nextOpen) resetForm();
            }
          }}
        >
          <DialogContent
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="max-w-xl gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
          >
            <DialogHeader className="border-b border-border px-6 py-4 pr-12">
              <DialogTitle className="text-[17px] font-extrabold text-foreground">
                Create Dispatch Route
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Assign a driver, vehicle, and delivery date. You can optionally add the first stop now.
              </DialogDescription>
            </DialogHeader>

            <div className="max-h-[68vh] overflow-y-auto px-6 py-4">
              <form id={CREATE_ROUTE_FORM_ID} onSubmit={handleSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">
                      Delivery Date <span className="text-destructive">*</span>
                    </label>
                    <Input
                      type="date"
                      value={deliveryDate}
                      onChange={(e) => setDeliveryDate(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Vehicle Number</label>
                    <Input
                      placeholder="e.g. MH12AB1234"
                      value={vehicleNumber}
                      onChange={(e) => setVehicleNumber(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Assign Driver Account (Optional)
                  </label>
                  <Select
                    value={driverUserId || "__none__"}
                    onValueChange={(val) => {
                      const nextId = val === "__none__" ? "" : val;
                      setDriverUserId(nextId);
                      const drv = (driversQ.data ?? []).find((d) => d.id === nextId);
                      if (drv) {
                        setDriverName(drv.full_name);
                        setDriverPhone(drv.mobile_number ?? "");
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select driver account (links to Driver Portal)" />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      <SelectItem value="__none__">Manual / external driver</SelectItem>
                      {(driversQ.data ?? []).map((drv) => (
                        <SelectItem key={drv.id} value={drv.id}>
                          {drv.full_name}
                          {drv.mobile_number ? ` · ${drv.mobile_number}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">
                      Driver Name <span className="text-destructive">*</span>
                    </label>
                    <Input
                      placeholder="e.g. Raju Sharma"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Driver Phone</label>
                    <Input
                      placeholder="e.g. +91 98765 43210"
                      value={driverPhone}
                      onChange={(e) => setDriverPhone(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Route Notes</label>
                  <Input
                    placeholder="Optional dispatch instructions or timing notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                <div className="rounded-xl border border-border bg-muted/20">
                  <button
                    type="button"
                    onClick={() => setShowStopSection((prev) => !prev)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-foreground"
                  >
                    <span>
                      Delivery Stops ({draftStops.length})
                    </span>
                    {showStopSection ? (
                      <ChevronUp className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                  </button>
                  {showStopSection ? (
                    <div className="space-y-3 border-t border-border px-4 py-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-foreground">
                          Link Confirmed Customer Order
                        </label>
                        <div className="flex gap-2">
                          <Select
                            value={selectedOrderId || "__none__"}
                            onValueChange={(val) =>
                              setSelectedOrderId(val === "__none__" ? "" : val)
                            }
                          >
                            <SelectTrigger className="flex-1">
                              <SelectValue
                                placeholder={
                                  (readyOrdersQ.data ?? []).length === 0
                                    ? "No confirmed / packed orders available"
                                    : "Select an order to add as a stop..."
                                }
                              />
                            </SelectTrigger>
                            <SelectContent className="max-h-64">
                              <SelectItem value="__none__">
                                {(readyOrdersQ.data ?? []).length === 0
                                  ? "No confirmed / packed orders available"
                                  : "Select an order to add as a stop..."}
                              </SelectItem>
                              {(readyOrdersQ.data ?? []).map((order) => (
                                <SelectItem key={order.id} value={order.id}>
                                  {order.order_number} — {order.customer_name} (₹
                                  {order.total_amount})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={!selectedOrderId || loadingOrderStop}
                            onClick={() => void handleAddOrderStop(selectedOrderId)}
                          >
                            {loadingOrderStop ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Plus className="h-4 w-4" />
                            )}
                            Add Order
                          </Button>
                        </div>
                      </div>

                      {draftStops.length > 0 ? (
                        <div className="space-y-2 rounded-lg border border-border bg-background p-2.5">
                          {draftStops.map((stop, idx) => (
                            <div
                              key={`${stop.order_id ?? "manual"}-${idx}`}
                              className="flex items-start justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-foreground">
                                  #{idx + 1} {stop.contact_name}{" "}
                                  {stop.order_number ? (
                                    <span className="ml-1 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                                      {stop.order_number}
                                    </span>
                                  ) : null}
                                </p>
                                <p className="truncate text-muted-foreground">
                                  {stop.address_snapshot}
                                </p>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 shrink-0 p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                onClick={() =>
                                  setDraftStops((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Remove stop"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      <div className="space-y-2.5 border-t border-border/70 pt-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Or Add Manual Stop
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-foreground">
                              Contact Name
                            </label>
                            <Input
                              placeholder="Recipient or business contact"
                              value={contactName}
                              onChange={(e) => setContactName(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-foreground">
                              Contact Phone
                            </label>
                            <Input
                              placeholder="+91 98765 00000"
                              value={contactPhone}
                              onChange={(e) => setContactPhone(e.target.value)}
                            />
                          </div>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Input
                            placeholder="Full street address & landmark"
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                            className="flex-1"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={handleAddManualStop}
                          >
                            <Plus className="h-4 w-4" />
                            Add Stop
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>

                {formError ? <p className="text-xs font-medium text-destructive">{formError}</p> : null}
              </form>
            </div>

            <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={createRouteMut.isPending}
                onClick={() => {
                  setCreateOpen(false);
                  resetForm();
                }}
              >
                Cancel
              </Button>
              <Button type="submit" form={CREATE_ROUTE_FORM_ID} disabled={createRouteMut.isPending}>
                {createRouteMut.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Truck className="h-4 w-4" />
                    Save Route
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Unified directory card matching Warehouse & Procurement */}
        <Card className="overflow-hidden rounded-2xl shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 print:hidden">
            <div className="flex items-center gap-2.5">
              <Truck className="h-5 w-5 shrink-0 text-primary" />
              <h2 className="text-lg font-bold leading-tight text-foreground">
                Dispatch Directory
              </h2>
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1">
              {routeTabs.map((tab) => {
                const active = routeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setRouteTab(tab.key)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                      active
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex min-h-[62px] flex-wrap items-center gap-3 border-b border-border bg-card px-5 py-3 print:hidden">
            <SearchInput
              value={routeSearch}
              onChange={setRouteSearch}
              placeholder="Search route #, driver, vehicle or stop..."
              className="min-w-[220px] flex-1"
            />
            <Select
              value={statusFilter || "all"}
              onValueChange={(val) => setStatusFilter(val === "all" ? "" : val)}
            >
              <SelectTrigger className="w-[165px]">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="planned">Planned</SelectItem>
                <SelectItem value="dispatched">Dispatched</SelectItem>
                <SelectItem value="in_transit">In Transit</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
            <Input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="h-9 sm:w-40"
            />
            {hasRouteFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setRouteSearch("");
                  setStatusFilter("");
                  setDateFilter("");
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>

          {/* Register Table — matching Warehouse & Procurement */}
          <CardContent className="p-0">
            <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] table-fixed border-collapse text-left text-[13px]">
              <thead className="border-b bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="w-[12%] whitespace-nowrap px-4 py-3">Route #</th>
                  <th className="w-[16%] whitespace-nowrap px-3 py-3">Driver</th>
                  <th className="w-[14%] whitespace-nowrap px-3 py-3">Vehicle</th>
                  <th className="w-[12%] whitespace-nowrap px-3 py-3">Date</th>
                  <th className="w-[9%] whitespace-nowrap px-3 py-3">Stops</th>
                  <th className="w-[16%] whitespace-nowrap px-3 py-3">Progress</th>
                  <th className="w-[12%] whitespace-nowrap px-3 py-3">Status</th>
                  <th className="w-[9%] whitespace-nowrap px-3 py-3 text-center print:hidden">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {routePagination.items.map((route) => {
                  const totalStops = route.stops.length;
                  const deliveredStops = route.stops.filter((s) => s.status === "delivered").length;
                  const progressPct =
                    totalStops > 0 ? Math.round((deliveredStops / totalStops) * 100) : 0;
                  const expanded = isRouteExpanded(route);

                  return (
                    <React.Fragment key={route.id}>
                      <tr
                        className="cursor-pointer transition-colors hover:bg-muted/30"
                        onClick={() => toggleRouteExpanded(route)}
                      >
                        <td className="whitespace-nowrap px-4 py-3 align-middle font-medium tabular-nums text-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            {expanded ? (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            )}
                            {route.route_code}
                          </span>
                        </td>
                        <td className="truncate px-3 py-3 align-middle font-medium text-foreground">
                          {route.driver_name}
                        </td>
                        <td className="truncate px-3 py-3 align-middle tabular-nums text-muted-foreground">
                          {route.vehicle_number ?? "Unassigned"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 align-middle tabular-nums text-muted-foreground">
                          {route.delivery_date}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 align-middle tabular-nums text-foreground">
                          {totalStops} {totalStops === 1 ? "stop" : "stops"}
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-all",
                                  progressPct === 100 ? "bg-success" : "bg-primary",
                                )}
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>
                            <span className="text-xs tabular-nums text-muted-foreground">
                              {deliveredStops}/{totalStops}
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 align-middle">
                          <StatusBadge
                            variant={routeBadgeVariant(route.status)}
                            className="capitalize"
                          >
                            {route.status.replaceAll("_", " ")}
                          </StatusBadge>
                        </td>
                        <td
                          className="whitespace-nowrap px-3 py-3 text-center align-middle print:hidden"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex justify-center">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 rounded-lg"
                                  aria-label={`Actions for ${route.route_code}`}
                                >
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                <DropdownMenuItem
                                  onSelect={() => toggleRouteExpanded(route)}
                                  className="cursor-pointer"
                                >
                                  <MapPin className="h-3.5 w-3.5" />
                                  {expanded ? "Hide Stops" : "View Stops"}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={() => setLoadSummaryRoute(route)}
                                  className="cursor-pointer"
                                >
                                  <Package className="h-3.5 w-3.5" />
                                  Load Summary
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={() => printRouteSheet(route)}
                                  className="cursor-pointer"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                  Print Route Sheet
                                </DropdownMenuItem>
                                {route.status !== "completed" && route.status !== "cancelled" ? (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onSelect={() => openEditRoute(route)}
                                      className="cursor-pointer"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                      Edit / Reassign
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onSelect={() => setAddingStopRoute(route)}
                                      className="cursor-pointer"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                      Add Stop
                                    </DropdownMenuItem>
                                  </>
                                ) : null}
                                {canUpdateDeliveries && route.status === "planned" ? (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      disabled={routeStatusMut.isPending}
                                      onSelect={() =>
                                        routeStatusMut.mutate({
                                          id: route.id,
                                          status: "dispatched",
                                        })
                                      }
                                      className="cursor-pointer text-primary focus:text-primary"
                                    >
                                      <Truck className="h-3.5 w-3.5" />
                                      Dispatch
                                    </DropdownMenuItem>
                                  </>
                                ) : null}
                                {canUpdateDeliveries &&
                                (route.status === "dispatched" ||
                                  route.status === "in_transit") ? (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      disabled={routeStatusMut.isPending}
                                      onSelect={() =>
                                        routeStatusMut.mutate({
                                          id: route.id,
                                          status: "completed",
                                        })
                                      }
                                      className="cursor-pointer text-primary focus:text-primary"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Mark Completed
                                    </DropdownMenuItem>
                                  </>
                                ) : null}
                                {route.status !== "completed" && route.status !== "cancelled" ? (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onSelect={() => {
                                        setCancellingRoute(route);
                                        setCancelReason("");
                                      }}
                                      className="cursor-pointer text-destructive focus:text-destructive"
                                    >
                                      <Ban className="h-3.5 w-3.5" />
                                      Cancel Route
                                    </DropdownMenuItem>
                                  </>
                                ) : null}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </td>
                      </tr>

                      {expanded ? (
                        <tr className="bg-muted/15">
                          <td colSpan={8} className="px-6 py-3.5">
                            {route.driver_phone ? (
                              <p className="mb-2.5 text-xs text-muted-foreground">
                                Driver phone:{" "}
                                <a
                                  href={`tel:${route.driver_phone}`}
                                  className="font-medium text-foreground hover:text-primary hover:underline"
                                >
                                  {route.driver_phone}
                                </a>
                              </p>
                            ) : null}
                            {totalStops === 0 ? (
                              <p className="py-1 text-xs text-muted-foreground">
                                No delivery stops attached to this route.
                              </p>
                            ) : (
                              <div className="relative space-y-2">
                                {route.stops.map((stop, idx) => {
                                  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.address_snapshot)}`;
                                  const isDelivered = stop.status === "delivered";
                                  const isLast = idx === totalStops - 1;
                                  return (
                                    <div key={stop.id} className="relative flex items-start gap-3">
                                      <div className="relative flex flex-col items-center self-stretch">
                                        <span
                                          className={cn(
                                            "z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold tabular-nums",
                                            isDelivered
                                              ? "border-success/30 bg-success/15 text-success"
                                              : stop.status === "out_for_delivery"
                                                ? "border-warning/40 bg-warning/15 text-warning"
                                                : "border-border bg-card text-foreground",
                                          )}
                                        >
                                          {isDelivered ? (
                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                          ) : (
                                            stop.stop_sequence
                                          )}
                                        </span>
                                        {!isLast ? (
                                          <span className="mt-1 w-px flex-1 bg-border" />
                                        ) : null}
                                      </div>

                                      <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-xl border border-border/80 bg-card px-3.5 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
                                        <div className="min-w-0 flex-1">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <p className="font-semibold text-foreground">
                                              {stop.contact_name}
                                            </p>
                                            {stop.order_id ? (
                                              <Link
                                                href={`/admin/orders/${stop.order_id}`}
                                                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary hover:underline"
                                              >
                                                <Package className="h-3 w-3" />
                                                View Order
                                              </Link>
                                            ) : null}
                                          </div>
                                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                            {stop.address_snapshot}
                                            {stop.contact_phone ? ` · ${stop.contact_phone}` : ""}
                                          </p>
                                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                                            <span>
                                              Crates: {stop.crates_dispatched} out /{" "}
                                              {stop.crates_returned} ret
                                            </span>
                                            {Number(stop.cod_expected_amount) > 0 ||
                                            Number(stop.cod_collected_amount) > 0 ? (
                                              <span>
                                                · COD: ₹{stop.cod_collected_amount} / ₹
                                                {stop.cod_expected_amount}
                                              </span>
                                            ) : null}
                                            {stop.pod_notes ? (
                                              <span>· Note: {stop.pod_notes}</span>
                                            ) : null}
                                          </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 print:hidden">
                                          <a
                                            href={mapsUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-input bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                                          >
                                            <ExternalLink className="h-3.5 w-3.5 text-primary" />
                                            Maps
                                          </a>
                                          <StatusBadge
                                            variant={stopBadgeVariant(stop.status)}
                                            className="capitalize"
                                          >
                                            {stop.status.replaceAll("_", " ")}
                                          </StatusBadge>
                                          {canUpdateDeliveries &&
                                          !isDelivered &&
                                          route.status !== "cancelled" ? (
                                            <>
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-8 px-2.5 text-xs"
                                                onClick={() => {
                                                  setDeliveringStop(stop);
                                                  setPodRecipient(stop.recipient_name ?? stop.contact_name);
                                                  setPodNotes(stop.pod_notes ?? "");
                                                  setPodCratesReturned(
                                                    String(stop.crates_returned || 0),
                                                  );
                                                  setPodCodCollected(
                                                    Number(stop.cod_collected_amount) > 0
                                                      ? stop.cod_collected_amount
                                                      : stop.cod_expected_amount,
                                                  );
                                                }}
                                              >
                                                Mark Delivered
                                              </Button>
                                              <Button
                                                size="sm"
                                                variant="ghost"
                                                className="h-8 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                onClick={() => {
                                                  setFailingStop(stop);
                                                  setFailReason(stop.pod_notes ?? "");
                                                }}
                                              >
                                                <XCircle className="h-3.5 w-3.5" />
                                                Failed
                                              </Button>
                                            </>
                                          ) : null}
                                          {!isDelivered &&
                                          route.status !== "completed" &&
                                          route.status !== "cancelled" ? (
                                            <Button
                                              size="sm"
                                              variant="ghost"
                                              className="h-8 w-8 p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                              disabled={removeStopMut.isPending}
                                              onClick={() =>
                                                removeStopMut.mutate({
                                                  routeId: route.id,
                                                  stopId: stop.id,
                                                })
                                              }
                                              aria-label="Remove stop"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                          ) : null}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        </tr>
                      ) : null}
                    </React.Fragment>
                  );
                })}

                {filteredRoutes.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-16 text-center">
                      <div className="mx-auto flex max-w-xs flex-col items-center">
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-primary">
                          <Truck className="h-5 w-5" />
                        </div>
                        <p className="mt-3 text-sm font-bold text-foreground">
                          {hasRouteFilters
                            ? "No matching routes"
                            : routeTab === "active"
                              ? "No open routes"
                              : routeTab === "completed"
                                ? "No completed routes"
                                : "No dispatch routes yet"}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {hasRouteFilters
                            ? "Try adjusting or clearing your filters."
                            : "New routes will appear here as they are scheduled."}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            </div>
            {filteredRoutes.length > 0 ? (
              <Pagination
                className="border-t border-border"
                page={routePagination.page}
                totalPages={routePagination.totalPages}
                totalItems={routePagination.totalItems}
                pageSize={routePageSize}
                onPageChange={setRoutePage}
                onPageSizeChange={(nextSize) => {
                  setRoutePageSize(nextSize);
                  setRoutePage(1);
                }}
              />
            ) : null}
          </CardContent>
        </Card>

        {/* Edit / Reassign Route Modal */}
        <Dialog
          open={Boolean(editingRoute)}
          onOpenChange={(open) => {
            if (!open && !editRouteMut.isPending) setEditingRoute(null);
          }}
        >
          <DialogContent className="max-w-lg rounded-2xl border border-border bg-card p-0 shadow-2xl">
            <DialogHeader className="border-b border-border px-6 py-4">
              <DialogTitle className="text-[17px] font-extrabold">
                Edit Route {editingRoute?.route_code}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Reassign driver, vehicle, date, or update notes.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 px-6 py-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Assign Driver Account</label>
                <Select
                  value={editDriverUserId || "__none__"}
                  onValueChange={(val) => {
                    const id = val === "__none__" ? "" : val;
                    setEditDriverUserId(id);
                    const drv = (driversQ.data ?? []).find((d) => d.id === id);
                    if (drv) {
                      setEditDriverName(drv.full_name);
                      setEditDriverPhone(drv.mobile_number ?? "");
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Manual / external driver" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Manual / external driver</SelectItem>
                    {(driversQ.data ?? []).map((drv) => (
                      <SelectItem key={drv.id} value={drv.id}>
                        {drv.full_name}
                        {drv.mobile_number ? ` · ${drv.mobile_number}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Delivery Date</label>
                  <Input
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Vehicle Number</label>
                  <Input value={editVehicle} onChange={(e) => setEditVehicle(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Driver Name *</label>
                  <Input
                    value={editDriverName}
                    onChange={(e) => setEditDriverName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Driver Phone</label>
                  <Input
                    value={editDriverPhone}
                    onChange={(e) => setEditDriverPhone(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Notes</label>
                <Input value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
              </div>
            </div>
            <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5">
              <Button variant="outline" onClick={() => setEditingRoute(null)}>
                Cancel
              </Button>
              <Button
                disabled={!editDriverName.trim() || editRouteMut.isPending}
                onClick={() => editRouteMut.mutate()}
              >
                {editRouteMut.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Cancel Route Modal */}
        <Dialog
          open={Boolean(cancellingRoute)}
          onOpenChange={(open) => {
            if (!open && !routeStatusMut.isPending) setCancellingRoute(null);
          }}
        >
          <DialogContent className="max-w-md rounded-2xl border border-border bg-card p-0 shadow-2xl">
            <DialogHeader className="border-b border-border px-6 py-4">
              <DialogTitle className="text-[17px] font-extrabold text-destructive">
                Cancel Route {cancellingRoute?.route_code}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Provide an optional reason for cancelling this dispatch route.
              </DialogDescription>
            </DialogHeader>
            <div className="px-6 py-4">
              <Input
                placeholder="e.g. Vehicle breakdown, merged with another route"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </div>
            <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5">
              <Button variant="outline" onClick={() => setCancellingRoute(null)}>
                Keep Route
              </Button>
              <Button
                variant="destructive"
                disabled={routeStatusMut.isPending}
                onClick={() => {
                  if (!cancellingRoute) return;
                  routeStatusMut.mutate({
                    id: cancellingRoute.id,
                    status: "cancelled",
                    reason: cancelReason || undefined,
                  });
                }}
              >
                Confirm Cancel
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Vehicle Load Summary Modal */}
        <Dialog
          open={Boolean(loadSummaryRoute)}
          onOpenChange={(open) => {
            if (!open) setLoadSummaryRoute(null);
          }}
        >
          <DialogContent className="max-w-2xl rounded-2xl border border-border bg-card p-0 shadow-2xl">
            <DialogHeader className="border-b border-border px-6 py-4">
              <DialogTitle className="text-[17px] font-extrabold">
                Load Summary · {loadSummaryRoute?.route_code}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Total items across linked orders to load onto{" "}
                {loadSummaryRoute?.vehicle_number ?? "the vehicle"}.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[60vh] overflow-y-auto px-6 py-4">
              {loadSummaryQ.isLoading ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  Calculating load summary...
                </p>
              ) : loadSummaryQ.data ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-lg border border-border bg-muted/20 p-3">
                      <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                        Orders
                      </p>
                      <p className="text-lg font-bold tabular-nums">
                        {loadSummaryQ.data.total_orders}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/20 p-3">
                      <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                        Crates Out
                      </p>
                      <p className="text-lg font-bold tabular-nums">
                        {loadSummaryQ.data.total_crates_dispatched}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/20 p-3">
                      <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                        COD Expected
                      </p>
                      <p className="text-lg font-bold tabular-nums">
                        ₹{loadSummaryQ.data.total_cod_expected}
                      </p>
                    </div>
                  </div>
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b bg-muted/30 text-left text-[11px] font-semibold uppercase text-muted-foreground">
                        <th className="px-3 py-2">Code</th>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2 text-right">Total Qty</th>
                        <th className="px-3 py-2 text-center">Orders</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {loadSummaryQ.data.items.map((item) => (
                        <tr key={`${item.product_id}-${item.unit}`}>
                          <td className="px-3 py-2 tabular-nums text-muted-foreground">
                            {item.product_code}
                          </td>
                          <td className="px-3 py-2 font-medium">
                            {item.product_name} ({item.hindi_name})
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">
                            {item.total_quantity} {item.unit}
                          </td>
                          <td className="px-3 py-2 text-center tabular-nums text-muted-foreground">
                            {item.order_count}
                          </td>
                        </tr>
                      ))}
                      {loadSummaryQ.data.items.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-xs text-muted-foreground">
                            No linked customer order items on this route yet.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
            <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5">
              <Button variant="outline" onClick={() => setLoadSummaryRoute(null)}>
                Close
              </Button>
              <Button
                disabled={!loadSummaryQ.data || !loadSummaryRoute}
                onClick={() => {
                  if (loadSummaryQ.data && loadSummaryRoute) {
                    printLoadSheet(loadSummaryQ.data, loadSummaryRoute);
                  }
                }}
              >
                <Printer className="h-4 w-4" />
                Print Load Sheet
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add Stop Modal */}
        <Dialog
          open={Boolean(addingStopRoute)}
          onOpenChange={(open) => {
            if (!open && !addStopMut.isPending) setAddingStopRoute(null);
          }}
        >
          <DialogContent className="max-w-lg rounded-2xl border border-border bg-card p-0 shadow-2xl">
            <DialogHeader className="border-b border-border px-6 py-4">
              <DialogTitle className="text-[17px] font-extrabold">
                Add Stop · {addingStopRoute?.route_code}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Link a confirmed order or enter a manual delivery stop.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 px-6 py-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Link Customer Order (Optional)</label>
                <Select
                  value={addStopOrderId || "__none__"}
                  onValueChange={(val) => setAddStopOrderId(val === "__none__" ? "" : val)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select an order..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    <SelectItem value="__none__">Manual stop (no linked order)</SelectItem>
                    {(readyOrdersQ.data ?? []).map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.order_number} — {o.customer_name} (₹{o.total_amount})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {!addStopOrderId ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      placeholder="Contact Name *"
                      value={addStopName}
                      onChange={(e) => setAddStopName(e.target.value)}
                    />
                    <Input
                      placeholder="Contact Phone"
                      value={addStopPhone}
                      onChange={(e) => setAddStopPhone(e.target.value)}
                    />
                  </div>
                  <Input
                    placeholder="Delivery Address *"
                    value={addStopAddress}
                    onChange={(e) => setAddStopAddress(e.target.value)}
                  />
                </>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Crates Dispatched</label>
                  <Input
                    type="number"
                    min="0"
                    value={addStopCrates}
                    onChange={(e) => setAddStopCrates(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">COD Expected (₹)</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={addStopCod}
                    onChange={(e) => setAddStopCod(e.target.value)}
                  />
                </div>
              </div>
            </div>
            <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5">
              <Button variant="outline" onClick={() => setAddingStopRoute(null)}>
                Cancel
              </Button>
              <Button
                disabled={
                  addStopMut.isPending ||
                  (!addStopOrderId && (!addStopName.trim() || !addStopAddress.trim()))
                }
                onClick={() => addStopMut.mutate()}
              >
                {addStopMut.isPending ? "Adding..." : "Add Stop"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Mark Delivered (POD + Crates + COD) Modal */}
        <Dialog
          open={Boolean(deliveringStop)}
          onOpenChange={(open) => {
            if (!open && !stopStatusMut.isPending) setDeliveringStop(null);
          }}
        >
          <DialogContent className="max-w-md rounded-2xl border border-border bg-card p-0 shadow-2xl">
            <DialogHeader className="border-b border-border px-6 py-4">
              <DialogTitle className="text-[17px] font-extrabold">
                Mark Stop Delivered
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {deliveringStop?.contact_name}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 px-6 py-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Received By</label>
                <Input
                  value={podRecipient}
                  onChange={(e) => setPodRecipient(e.target.value)}
                  placeholder="Recipient name"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-semibold">
                    Crates Returned (Out: {deliveringStop?.crates_dispatched ?? 0})
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={podCratesReturned}
                    onChange={(e) => setPodCratesReturned(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">
                    COD Collected (Due: ₹{deliveringStop?.cod_expected_amount ?? "0.00"})
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={podCodCollected}
                    onChange={(e) => setPodCodCollected(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">POD Notes</label>
                <Input
                  value={podNotes}
                  onChange={(e) => setPodNotes(e.target.value)}
                  placeholder="Optional delivery remarks"
                />
              </div>
            </div>
            <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5">
              <Button variant="outline" onClick={() => setDeliveringStop(null)}>
                Cancel
              </Button>
              <Button
                disabled={stopStatusMut.isPending}
                onClick={() => {
                  if (!deliveringStop) return;
                  stopStatusMut.mutate({
                    id: deliveringStop.id,
                    status: "delivered",
                    recipient_name: podRecipient || undefined,
                    pod_notes: podNotes || undefined,
                    crates_returned: Number(podCratesReturned || 0),
                    cod_collected_amount: podCodCollected || "0.00",
                  });
                }}
              >
                Confirm Delivered
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Mark Stop Failed Modal */}
        <Dialog
          open={Boolean(failingStop)}
          onOpenChange={(open) => {
            if (!open && !stopStatusMut.isPending) setFailingStop(null);
          }}
        >
          <DialogContent className="max-w-md rounded-2xl border border-border bg-card p-0 shadow-2xl">
            <DialogHeader className="border-b border-border px-6 py-4">
              <DialogTitle className="text-[17px] font-extrabold text-destructive">
                Mark Stop Failed
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Record why delivery to {failingStop?.contact_name} could not be completed.
              </DialogDescription>
            </DialogHeader>
            <div className="px-6 py-4">
              <Input
                placeholder="e.g. Shop closed, customer unreachable, rejected quality"
                value={failReason}
                onChange={(e) => setFailReason(e.target.value)}
              />
            </div>
            <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5">
              <Button variant="outline" onClick={() => setFailingStop(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={stopStatusMut.isPending}
                onClick={() => {
                  if (!failingStop) return;
                  stopStatusMut.mutate({
                    id: failingStop.id,
                    status: "failed",
                    pod_notes: failReason || "Delivery failed",
                  });
                }}
              >
                Confirm Failed
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppShell>
  );
}

export default function OperationsDispatchPage() {
  return (
    <RouteGuard requiredPermissions={["logistics.manage"]}>
      <DispatchContent />
    </RouteGuard>
  );
}
