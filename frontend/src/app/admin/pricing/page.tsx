"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  History,
  IndianRupee,
  MoreVertical,
  Package,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Upload,
  X,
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
import { computeLiveMarginPreview } from "@/features/pricing/pricing-utils";
import { cn, todayBusinessISO } from "@/lib/utils";
import { pricingService } from "@/services/pricing.service";
import type { PricingWorkspaceRow } from "@/types/pricing";

type SectionTab = "market-rates" | "pricing-engine" | "history";

interface MarketDraft {
  farmer_existing_price: string;
  mandi_wholesale_price: string;
  customer_existing_price: string;
  market_name: string;
  dirty: boolean;
}

interface ProposalDraft {
  farmer_purchase_price: string;
  customer_selling_price: string;
  effective_date: string;
  is_override: boolean;
  override_reason: string;
  dirty: boolean;
}

interface RuleDraft {
  productId: string;
  productName: string;
  target_farmer_benefit_rs: string;
  target_customer_discount_rs: string;
  estimated_operating_cost_per_unit: string;
  estimated_wastage_percent: string;
  min_margin_percent: string;
}

function todayISO() {
  return todayBusinessISO();
}

function formatMoney(value: number): string {
  return `₹${value.toFixed(2)}`;
}

function formatPct(value: number): string {
  return `${value.toFixed(2)}%`;
}

function csvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export default function PricingPage() {
  const { user, hasPermission } = useAuth();
  const isSuperAdmin = Boolean(user?.roles?.includes("super_admin"));
  const canManage = hasPermission("pricing.manage");
  const canApprove = hasPermission("pricing.approve");
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<SectionTab>("market-rates");
  const [historySubTab, setHistorySubTab] = React.useState<"prices" | "market">("prices");
  const [search, setSearch] = React.useState("");
  const [rateDate, setRateDate] = React.useState(todayISO);
  const [effectiveDate, setEffectiveDate] = React.useState(todayISO);
  const [marginFilter, setMarginFilter] = React.useState<
    "all" | "below-min" | "missing-market"
  >("all");
  const [importCsvOpen, setImportCsvOpen] = React.useState(false);
  const [importCsvText, setImportCsvText] = React.useState(
    "product_code,farmer_rate,mandi_rate,customer_rate,market_name\n",
  );
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const [marketDrafts, setMarketDrafts] = React.useState<Record<string, MarketDraft>>({});
  const [proposalDrafts, setProposalDrafts] = React.useState<Record<string, ProposalDraft>>({});
  const [editingRule, setEditingRule] = React.useState<RuleDraft | null>(null);
  const [workspacePage, setWorkspacePage] = React.useState(1);
  const [workspacePageSize, setWorkspacePageSize] = React.useState(10);
  const [marketHistoryPage, setMarketHistoryPage] = React.useState(1);
  const [marketHistoryPageSize, setMarketHistoryPageSize] = React.useState(10);
  const [historyPage, setHistoryPage] = React.useState(1);
  const [historyPageSize, setHistoryPageSize] = React.useState(10);

  React.useEffect(() => {
    if (!statusMessage) return;
    const timer = window.setTimeout(() => {
      setStatusMessage(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  React.useEffect(() => {
    setWorkspacePage(1);
    setMarketHistoryPage(1);
    setHistoryPage(1);
  }, [search, marginFilter]);

  const workspaceQuery = useQuery({
    queryKey: ["pricing-workspace", search],
    queryFn: () => pricingService.getWorkspace({ search: search || undefined, page_size: 100 }),
  });

  const marketRatesQuery = useQuery({
    queryKey: ["pricing-market-rates", search, marketHistoryPage, marketHistoryPageSize],
    queryFn: () =>
      pricingService.listMarketRates({
        search: search || undefined,
        page: marketHistoryPage,
        page_size: marketHistoryPageSize,
      }),
    enabled: activeTab === "history" && historySubTab === "market",
  });

  const historyQuery = useQuery({
    queryKey: ["pricing-history", search, historyPage, historyPageSize],
    queryFn: () =>
      pricingService.listHistory({
        search: search || undefined,
        page: historyPage,
        page_size: historyPageSize,
      }),
    enabled: activeTab === "history" && historySubTab === "prices",
  });

  const rows = React.useMemo(() => workspaceQuery.data?.data ?? [], [workspaceQuery.data]);

  const isRowBelowMinMargin = React.useCallback(
    (row: PricingWorkspaceRow) => {
      const draft = proposalDrafts[row.product_id];
      const purchase =
        draft?.farmer_purchase_price ??
        row.pending_price?.farmer_purchase_price ??
        row.current_price?.farmer_purchase_price ??
        "";
      const selling =
        draft?.customer_selling_price ??
        row.pending_price?.customer_selling_price ??
        row.current_price?.customer_selling_price ??
        "";
      if (purchase === "" || selling === "") {
        return Boolean(row.suggestion && !row.suggestion.objectives_met);
      }
      const mp = row.latest_market_price;
      const preview = computeLiveMarginPreview({
        purchasePrice: Number(purchase),
        sellingPrice: Number(selling),
        operatingCost: Number(row.rule.estimated_operating_cost_per_unit),
        wastagePercent: Number(row.rule.estimated_wastage_percent),
        minMarginPercent: Number(row.rule.min_margin_percent),
        farmerExistingPrice: mp ? Number(mp.farmer_existing_price) : null,
        customerExistingPrice: mp ? Number(mp.customer_existing_price) : null,
      });
      return preview.isNegativeMargin || preview.isBelowMinMargin;
    },
    [proposalDrafts],
  );

  const belowMinMarginCount = React.useMemo(
    () => rows.filter(isRowBelowMinMargin).length,
    [rows, isRowBelowMinMargin],
  );
  const missingMarketRateCount = React.useMemo(
    () => rows.filter((r) => r.latest_market_price === null).length,
    [rows],
  );

  const filteredWorkspaceRows = React.useMemo(() => {
    if (activeTab !== "pricing-engine" || marginFilter === "all") return rows;
    if (marginFilter === "below-min") return rows.filter(isRowBelowMinMargin);
    return rows.filter((r) => r.latest_market_price === null);
  }, [activeTab, rows, marginFilter, isRowBelowMinMargin]);

  const workspacePagination = React.useMemo(
    () => paginateRows(filteredWorkspaceRows, workspacePage, workspacePageSize),
    [filteredWorkspaceRows, workspacePage, workspacePageSize],
  );

  React.useEffect(() => {
    if (!rows.length) return;
    setMarketDrafts((prev) => {
      const next = { ...prev };
      for (const row of rows) {
        const existing = next[row.product_id];
        if (!existing || !existing.dirty) {
          next[row.product_id] = {
            farmer_existing_price: row.latest_market_price?.farmer_existing_price ?? "",
            mandi_wholesale_price: row.latest_market_price?.mandi_wholesale_price ?? "",
            customer_existing_price: row.latest_market_price?.customer_existing_price ?? "",
            market_name: row.latest_market_price?.market_name ?? "Azadpur Mandi",
            dirty: false,
          };
        }
      }
      return next;
    });
    setProposalDrafts((prev) => {
      const next = { ...prev };
      for (const row of rows) {
        const existing = next[row.product_id];
        if (!existing || !existing.dirty) {
          const base = row.pending_price ?? row.current_price;
          next[row.product_id] = {
            farmer_purchase_price:
              base?.farmer_purchase_price ?? row.suggestion?.suggested_purchase_price ?? "",
            customer_selling_price:
              base?.customer_selling_price ?? row.suggestion?.suggested_selling_price ?? "",
            effective_date: base?.effective_date ?? todayISO(),
            is_override: false,
            override_reason: "",
            dirty: false,
          };
        }
      }
      return next;
    });
  }, [rows]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["pricing-workspace"] });
    queryClient.invalidateQueries({ queryKey: ["pricing-market-rates"] });
    queryClient.invalidateQueries({ queryKey: ["pricing-history"] });
  };

  const saveMarketRatesMutation = useMutation({
    mutationFn: () => {
      const dirtyItems = rows
        .map((row) => {
          const draft = marketDrafts[row.product_id];
          if (
            !draft ||
            !draft.dirty ||
            draft.farmer_existing_price === "" ||
            draft.mandi_wholesale_price === "" ||
            draft.customer_existing_price === ""
          ) {
            return null;
          }
          return {
            product_id: row.product_id,
            price_date: rateDate,
            farmer_existing_price: draft.farmer_existing_price,
            mandi_wholesale_price: draft.mandi_wholesale_price,
            customer_existing_price: draft.customer_existing_price,
            market_name: draft.market_name || "Local Mandi",
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (dirtyItems.length === 0) {
        throw new Error("Modify at least one product's market rates before saving.");
      }
      return pricingService.bulkUpsertMarketRates(dirtyItems);
    },
    onSuccess: (saved) => {
      setErrorMessage(null);
      setStatusMessage(`Saved ${saved.length} daily market rate(s) for ${rateDate}.`);
      setMarketDrafts({});
      invalidateAll();
    },
    onError: (err: Error) => {
      setStatusMessage(null);
      setErrorMessage(err.message);
    },
  });

  const saveRuleMutation = useMutation({
    mutationFn: (draft: RuleDraft) =>
      pricingService.upsertRule(draft.productId, {
        target_farmer_benefit_rs: draft.target_farmer_benefit_rs,
        target_customer_discount_rs: draft.target_customer_discount_rs,
        estimated_operating_cost_per_unit: draft.estimated_operating_cost_per_unit,
        estimated_wastage_percent: draft.estimated_wastage_percent,
        min_margin_percent: draft.min_margin_percent,
      }),
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage("Pricing rule updated and suggestions recalculated.");
      setEditingRule(null);
      invalidateAll();
    },
    onError: (err: Error) => {
      setStatusMessage(null);
      setErrorMessage(err.message);
    },
  });

  const submitProposalsMutation = useMutation({
    mutationFn: (publishImmediately: boolean) => {
      const dirtyItems = rows
        .map((row) => {
          const draft = proposalDrafts[row.product_id];
          if (
            !draft ||
            !draft.dirty ||
            draft.farmer_purchase_price === "" ||
            draft.customer_selling_price === ""
          ) {
            return null;
          }
          return {
            product_id: row.product_id,
            farmer_purchase_price: draft.farmer_purchase_price,
            customer_selling_price: draft.customer_selling_price,
            effective_date: effectiveDate || draft.effective_date || todayISO(),
            operating_cost_per_unit: row.rule.estimated_operating_cost_per_unit,
            wastage_percent: row.rule.estimated_wastage_percent,
            min_margin_percent: row.rule.min_margin_percent,
            is_override: draft.is_override,
            override_reason: draft.is_override ? draft.override_reason : null,
            publish_immediately: publishImmediately,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (dirtyItems.length === 0) {
        throw new Error("Update at least one product's purchase or selling price first.");
      }
      return pricingService.submitBulkProposals(dirtyItems);
    },
    onSuccess: (saved) => {
      setErrorMessage(null);
      setStatusMessage(
        isSuperAdmin
          ? `Published ${saved.length} pricing update(s).`
          : `Submitted ${saved.length} pricing update(s).`,
      );
      setProposalDrafts({});
      invalidateAll();
    },
    onError: (err: Error) => {
      setStatusMessage(null);
      setErrorMessage(err.message);
    },
  });

  const decideMutation = useMutation({
    mutationFn: (vars: { priceId: string; action: "approve" | "reject"; reason?: string }) =>
      pricingService.decidePrice(vars.priceId, { action: vars.action, reason: vars.reason }),
    onSuccess: (res) => {
      setErrorMessage(null);
      setStatusMessage(`Price proposal ${res.approval_status}.`);
      invalidateAll();
    },
    onError: (err: Error) => {
      setStatusMessage(null);
      setErrorMessage(err.message);
    },
  });

  const applySuggestionForRow = (row: PricingWorkspaceRow) => {
    if (!row.suggestion) return;
    setProposalDrafts((prev) => ({
      ...prev,
      [row.product_id]: {
        farmer_purchase_price: row.suggestion!.suggested_purchase_price,
        customer_selling_price: row.suggestion!.suggested_selling_price,
        effective_date: prev[row.product_id]?.effective_date || todayISO(),
        is_override: false,
        override_reason: "",
        dirty: true,
      },
    }));
  };

  const resetProposalRow = (row: PricingWorkspaceRow) => {
    const base = row.pending_price ?? row.current_price;
    setProposalDrafts((prev) => ({
      ...prev,
      [row.product_id]: {
        farmer_purchase_price:
          base?.farmer_purchase_price ?? row.suggestion?.suggested_purchase_price ?? "",
        customer_selling_price:
          base?.customer_selling_price ?? row.suggestion?.suggested_selling_price ?? "",
        effective_date: base?.effective_date ?? todayISO(),
        is_override: false,
        override_reason: "",
        dirty: false,
      },
    }));
  };

  const applyAllSuggestions = () => {
    setProposalDrafts((prev) => {
      const next = { ...prev };
      for (const row of rows) {
        if (!row.suggestion) continue;
        next[row.product_id] = {
          farmer_purchase_price: row.suggestion.suggested_purchase_price,
          customer_selling_price: row.suggestion.suggested_selling_price,
          effective_date: prev[row.product_id]?.effective_date || todayISO(),
          is_override: false,
          override_reason: "",
          dirty: true,
        };
      }
      return next;
    });
    setStatusMessage("Applied suggested prices to rows with market rates. Review warnings before saving.");
    setErrorMessage(null);
  };

  const handleExportMarketCsv = () => {
    const header = [
      "product_code",
      "product_name",
      "farmer_rate",
      "mandi_rate",
      "customer_rate",
      "market_name",
    ];
    const lines = [
      header.join(","),
      ...rows.map((row) => {
        const draft = marketDrafts[row.product_id];
        return [
          csvCell(row.product_code),
          csvCell(row.product_name),
          csvCell(draft?.farmer_existing_price ?? row.latest_market_price?.farmer_existing_price ?? ""),
          csvCell(draft?.mandi_wholesale_price ?? row.latest_market_price?.mandi_wholesale_price ?? ""),
          csvCell(
            draft?.customer_existing_price ?? row.latest_market_price?.customer_existing_price ?? "",
          ),
          csvCell(draft?.market_name ?? row.latest_market_price?.market_name ?? "Azadpur Mandi"),
        ].join(",");
      }),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `daily-market-rates-${rateDate}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setStatusMessage(`Exported ${rows.length} product market rate row(s) to CSV.`);
    setErrorMessage(null);
  };

  const handleImportMarketCsv = () => {
    const lines = importCsvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      setErrorMessage("CSV must include a header row and at least one data row.");
      return;
    }
    const headers = parseCsvLine(lines[0] ?? "").map((h) => h.toLowerCase());
    const idxCode = headers.indexOf("product_code");
    const idxFarmer = headers.indexOf("farmer_rate");
    const idxMandi = headers.indexOf("mandi_rate");
    const idxCust = headers.indexOf("customer_rate");
    const idxMarket = headers.indexOf("market_name");
    if (idxCode === -1 || idxFarmer === -1 || idxMandi === -1 || idxCust === -1) {
      setErrorMessage(
        "Required columns: product_code, farmer_rate, mandi_rate, customer_rate (optional: market_name).",
      );
      return;
    }

    const byCode = new Map(rows.map((r) => [r.product_code.toUpperCase(), r]));
    let applied = 0;
    const unmatched: string[] = [];

    setMarketDrafts((prev) => {
      const next = { ...prev };
      for (const line of lines.slice(1)) {
        const cols = parseCsvLine(line);
        const code = (cols[idxCode] ?? "").toUpperCase();
        const row = byCode.get(code);
        if (!row) {
          if (code) unmatched.push(code);
          continue;
        }
        const existing = next[row.product_id];
        next[row.product_id] = {
          farmer_existing_price: cols[idxFarmer] ?? existing?.farmer_existing_price ?? "",
          mandi_wholesale_price: cols[idxMandi] ?? existing?.mandi_wholesale_price ?? "",
          customer_existing_price: cols[idxCust] ?? existing?.customer_existing_price ?? "",
          market_name:
            idxMarket !== -1 && cols[idxMarket]
              ? cols[idxMarket]
              : existing?.market_name ?? row.latest_market_price?.market_name ?? "Azadpur Mandi",
          dirty: true,
        };
        applied++;
      }
      return next;
    });

    setImportCsvOpen(false);
    if (applied === 0) {
      setErrorMessage(
        `No matching product codes found${unmatched.length ? ` (${unmatched.slice(0, 5).join(", ")})` : ""}.`,
      );
      return;
    }
    setErrorMessage(
      unmatched.length > 0 ? `Unmatched product codes skipped: ${unmatched.slice(0, 5).join(", ")}.` : null,
    );
    setStatusMessage(
      `Loaded ${applied} market rate row(s) from CSV. Click "Save Market Rates" to persist.`,
    );
  };

  const unachievableSuggestions = rows.filter((r) => r.suggestion && !r.suggestion.objectives_met);
  const publishedCount = rows.filter((r) => r.current_price !== null).length;
  const pendingCount = rows.filter((r) => r.pending_price !== null).length;

  const sectionTabs: { key: SectionTab; label: string; icon: typeof TrendingUp }[] = [
    { key: "market-rates", label: "Daily Market Rates", icon: TrendingUp },
    { key: "pricing-engine", label: "Purchase and Selling Prices", icon: IndianRupee },
    { key: "history", label: "Price History", icon: History },
  ];

  return (
    <RouteGuard requiredPermissions={["pricing.read"]}>
      <AppShell>
        <div className="space-y-5">
          {/* Flat ASL-Eats title row */}
          <div className="flex min-h-[38px] flex-wrap items-center justify-between gap-3">
            <h1 className="text-[24px] font-extrabold tracking-tight text-foreground">
              Pricing Engine
            </h1>
            {activeTab === "pricing-engine" && canManage ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={applyAllSuggestions}>
                  <Sparkles className="h-4 w-4" />
                  Use Suggested Prices
                </Button>
                {!isSuperAdmin ? (
                  <Button
                    variant="outline"
                    onClick={() => submitProposalsMutation.mutate(false)}
                    disabled={submitProposalsMutation.isPending}
                  >
                    Submit for Approval
                  </Button>
                ) : null}
                {canApprove || isSuperAdmin ? (
                  <Button
                    onClick={() => submitProposalsMutation.mutate(true)}
                    disabled={submitProposalsMutation.isPending}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {isSuperAdmin ? "Save & Publish" : "Approve & Publish"}
                  </Button>
                ) : null}
              </div>
            ) : activeTab === "market-rates" ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  disabled={rows.length === 0}
                  onClick={handleExportMarketCsv}
                >
                  <Download className="h-4 w-4" />
                  Export CSV
                </Button>
                {canManage ? (
                  <>
                    <Button variant="outline" onClick={() => setImportCsvOpen(true)}>
                      <Upload className="h-4 w-4" />
                      Import CSV
                    </Button>
                    <Button
                      onClick={() => saveMarketRatesMutation.mutate()}
                      disabled={saveMarketRatesMutation.isPending}
                    >
                      {saveMarketRatesMutation.isPending ? "Saving..." : "Save Market Rates"}
                    </Button>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* 4-column KPI strip matching Procurement style */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Products"
              value={rows.length}
              icon={Package}
              variant="hero"
            />
            <KpiCard
              label="Published Prices"
              value={publishedCount}
              icon={CheckCircle2}
              theme="green"
            />
            <KpiCard
              label="Pending Approval"
              value={pendingCount}
              icon={Clock}
              theme="amber"
            />
            <KpiCard
              label="Margin Alerts"
              value={unachievableSuggestions.length}
              icon={AlertTriangle}
              theme="red"
              valueClassName={unachievableSuggestions.length > 0 ? "text-destructive" : undefined}
            />
          </div>

          {statusMessage ? (
            <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm text-foreground">
              {statusMessage}
            </div>
          ) : null}

          {errorMessage ? (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
              {errorMessage}
            </div>
          ) : null}

          {/* Unified header + segmented pill tabs + search toolbar */}
          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="flex items-center gap-2">
                {activeTab === "market-rates" ? (
                  <TrendingUp className="h-4 w-4 shrink-0 text-primary" />
                ) : activeTab === "history" ? (
                  <History className="h-4 w-4 shrink-0 text-primary" />
                ) : (
                  <IndianRupee className="h-4 w-4 shrink-0 text-primary" />
                )}
                <h2 className="text-[15px] font-bold text-foreground">
                  {activeTab === "market-rates"
                    ? "Daily Market Rates"
                    : activeTab === "history"
                      ? "Price History"
                      : "Purchase & Selling Prices"}
                </h2>
              </div>

              <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1">
                {sectionTabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                        active
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search product name or code"
                className="min-w-[220px] flex-1"
              />
              {activeTab === "market-rates" ? (
                <div className="flex items-center gap-2">
                  <label htmlFor="rate-date" className="text-xs font-medium text-muted-foreground">
                    Date
                  </label>
                  <Input
                    id="rate-date"
                    type="date"
                    value={rateDate}
                    onChange={(e) => setRateDate(e.target.value)}
                    className="w-40"
                  />
                </div>
              ) : null}
              {activeTab === "pricing-engine" ? (
                <>
                  <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1">
                    {(
                      [
                        { key: "all", label: "All", count: rows.length },
                        { key: "below-min", label: "Below Min Margin", count: belowMinMarginCount },
                        {
                          key: "missing-market",
                          label: "Missing Market Rate",
                          count: missingMarketRateCount,
                        },
                      ] as const
                    ).map((chip) => {
                      const active = marginFilter === chip.key;
                      return (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={() => setMarginFilter(chip.key)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all",
                            active
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <span>{chip.label}</span>
                          <span className="tabular-nums opacity-85">{chip.count}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="bulk-effective-date"
                      className="text-xs font-medium text-muted-foreground"
                    >
                      Effective
                    </label>
                    <Input
                      id="bulk-effective-date"
                      type="date"
                      value={effectiveDate}
                      onChange={(e) => setEffectiveDate(e.target.value)}
                      className="w-40"
                    />
                  </div>
                </>
              ) : null}
              {activeTab === "history" ? (
                <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1">
                  <button
                    type="button"
                    onClick={() => setHistorySubTab("prices")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                      historySubTab === "prices"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <IndianRupee className="h-3.5 w-3.5" />
                    <span>Published Prices</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistorySubTab("market")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                      historySubTab === "market"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span>Daily Market History</span>
                  </button>
                </div>
              ) : null}
            </div>

          {activeTab === "market-rates" ? (
            <>
                <CardContent className="overflow-x-auto p-0">
                  <table className="w-full min-w-[820px] table-fixed border-collapse text-left text-[13px]">
                    <thead className="border-b bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="w-[28%] whitespace-nowrap px-4 py-3">Product</th>
                        <th className="w-[16%] whitespace-nowrap px-4 py-3">Farmer Rate (₹)</th>
                        <th className="w-[16%] whitespace-nowrap px-4 py-3">Mandi Wholesale (₹)</th>
                        <th className="w-[18%] whitespace-nowrap px-4 py-3">
                          Customer Supplier Rate (₹)
                        </th>
                        <th className="w-[22%] whitespace-nowrap px-4 py-3">Market / Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {workspacePagination.items.map((row) => {
                        const draft = marketDrafts[row.product_id] ?? {
                          farmer_existing_price: "",
                          mandi_wholesale_price: "",
                          customer_existing_price: "",
                          market_name: "Azadpur Mandi",
                          dirty: false,
                        };
                        return (
                          <tr key={row.product_id} className="transition-colors hover:bg-muted/30">
                            <td className="px-4 py-3 align-middle">
                              <div className="truncate font-medium text-foreground">
                                {row.product_name}
                              </div>
                              <div className="truncate text-xs text-muted-foreground">
                                {row.product_code} · {row.hindi_name} / {row.base_unit}
                              </div>
                            </td>
                            <td className="px-4 py-3 align-middle">
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                disabled={!canManage}
                                value={draft.farmer_existing_price}
                                onChange={(e) =>
                                  setMarketDrafts((prev) => ({
                                    ...prev,
                                    [row.product_id]: {
                                      ...draft,
                                      farmer_existing_price: e.target.value,
                                      dirty: true,
                                    },
                                  }))
                                }
                                className="w-full tabular-nums"
                              />
                            </td>
                            <td className="px-4 py-3 align-middle">
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                disabled={!canManage}
                                value={draft.mandi_wholesale_price}
                                onChange={(e) =>
                                  setMarketDrafts((prev) => ({
                                    ...prev,
                                    [row.product_id]: {
                                      ...draft,
                                      mandi_wholesale_price: e.target.value,
                                      dirty: true,
                                    },
                                  }))
                                }
                                className="w-full tabular-nums"
                              />
                            </td>
                            <td className="px-4 py-3 align-middle">
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                disabled={!canManage}
                                value={draft.customer_existing_price}
                                onChange={(e) =>
                                  setMarketDrafts((prev) => ({
                                    ...prev,
                                    [row.product_id]: {
                                      ...draft,
                                      customer_existing_price: e.target.value,
                                      dirty: true,
                                    },
                                  }))
                                }
                                className="w-full tabular-nums"
                              />
                            </td>
                            <td className="px-4 py-3 align-middle">
                              <Input
                                disabled={!canManage}
                                value={draft.market_name}
                                onChange={(e) =>
                                  setMarketDrafts((prev) => ({
                                    ...prev,
                                    [row.product_id]: {
                                      ...draft,
                                      market_name: e.target.value,
                                      dirty: true,
                                    },
                                  }))
                                }
                                className="w-full"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </CardContent>
                <Pagination
                  className="border-t border-border"
                  page={workspacePagination.page}
                  totalPages={workspacePagination.totalPages}
                  totalItems={workspacePagination.totalItems}
                  pageSize={workspacePageSize}
                  onPageChange={setWorkspacePage}
                  onPageSizeChange={(nextSize) => {
                    setWorkspacePageSize(nextSize);
                    setWorkspacePage(1);
                  }}
                />
            </>
          ) : null}

          {activeTab === "pricing-engine" ? (
            <>
              {unachievableSuggestions.length > 0 ? (
                <div className="flex items-start gap-2 border-b border-destructive/30 bg-destructive/10 px-5 py-3 text-sm text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-medium">
                      {unachievableSuggestions.length} product(s) cannot achieve all three pricing
                      objectives simultaneously:
                    </p>
                    <ul className="mt-1 list-disc pl-4 text-xs">
                      {unachievableSuggestions.slice(0, 4).map((r) => (
                        <li key={r.product_id}>
                          {r.product_name}: {r.suggestion?.warning_message}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : null}

              <Dialog
                open={Boolean(editingRule)}
                onOpenChange={(nextOpen) => {
                  if (!nextOpen && !saveRuleMutation.isPending) {
                    setEditingRule(null);
                  }
                }}
              >
                <DialogContent
                  onOpenAutoFocus={(e) => e.preventDefault()}
                  className="max-w-lg gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl"
                >
                  <DialogHeader className="border-b border-border px-6 py-4 pr-12">
                    <DialogTitle className="text-[17px] font-extrabold text-foreground">
                      Pricing Rules{editingRule ? ` — ${editingRule.productName}` : ""}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                      Configure target farmer benefit, customer discount, operating cost, wastage
                      %, and minimum required margin %.
                    </DialogDescription>
                  </DialogHeader>

                  {editingRule ? (
                    <form
                      id="pricing-rule-modal-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveRuleMutation.mutate(editingRule);
                      }}
                      className="grid gap-4 px-6 py-5 sm:grid-cols-2"
                    >
                      <div className="space-y-1.5">
                        <label
                          htmlFor="rule-farmer-benefit"
                          className="text-xs font-semibold text-foreground"
                        >
                          Target Farmer Benefit (₹)
                        </label>
                        <Input
                          id="rule-farmer-benefit"
                          type="number"
                          step="0.01"
                          min="0"
                          className="tabular-nums"
                          value={editingRule.target_farmer_benefit_rs}
                          onChange={(e) =>
                            setEditingRule({
                              ...editingRule,
                              target_farmer_benefit_rs: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="rule-customer-discount"
                          className="text-xs font-semibold text-foreground"
                        >
                          Target Customer Discount (₹)
                        </label>
                        <Input
                          id="rule-customer-discount"
                          type="number"
                          step="0.01"
                          min="0"
                          className="tabular-nums"
                          value={editingRule.target_customer_discount_rs}
                          onChange={(e) =>
                            setEditingRule({
                              ...editingRule,
                              target_customer_discount_rs: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="rule-operating-cost"
                          className="text-xs font-semibold text-foreground"
                        >
                          Operating Cost / Unit (₹)
                        </label>
                        <Input
                          id="rule-operating-cost"
                          type="number"
                          step="0.01"
                          min="0"
                          className="tabular-nums"
                          value={editingRule.estimated_operating_cost_per_unit}
                          onChange={(e) =>
                            setEditingRule({
                              ...editingRule,
                              estimated_operating_cost_per_unit: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="rule-wastage"
                          className="text-xs font-semibold text-foreground"
                        >
                          Wastage (%)
                        </label>
                        <Input
                          id="rule-wastage"
                          type="number"
                          step="0.01"
                          min="0"
                          max="99"
                          className="tabular-nums"
                          value={editingRule.estimated_wastage_percent}
                          onChange={(e) =>
                            setEditingRule({
                              ...editingRule,
                              estimated_wastage_percent: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <label
                          htmlFor="rule-min-margin"
                          className="text-xs font-semibold text-foreground"
                        >
                          Min Margin (%)
                        </label>
                        <Input
                          id="rule-min-margin"
                          type="number"
                          step="0.01"
                          min="0"
                          max="99"
                          className="tabular-nums"
                          value={editingRule.min_margin_percent}
                          onChange={(e) =>
                            setEditingRule({
                              ...editingRule,
                              min_margin_percent: e.target.value,
                            })
                          }
                        />
                      </div>
                    </form>
                  ) : null}

                  <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3.5 sm:justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saveRuleMutation.isPending}
                      onClick={() => setEditingRule(null)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      form="pricing-rule-modal-form"
                      disabled={!editingRule || saveRuleMutation.isPending}
                    >
                      {saveRuleMutation.isPending ? "Saving..." : "Save Rule"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[1040px] table-fixed border-collapse text-left text-[13px]">
                    <thead className="border-b bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="w-[16%] whitespace-nowrap px-4 py-3">Product</th>
                        <th className="w-[7%] whitespace-nowrap px-3 py-3">Farmer Mkt</th>
                        <th className="w-[7%] whitespace-nowrap px-3 py-3">Mandi</th>
                        <th className="w-[7%] whitespace-nowrap px-3 py-3">Cust Mkt</th>
                        <th className="w-[10%] whitespace-nowrap px-3 py-3">Our Purchase (₹)</th>
                        <th className="w-[10%] whitespace-nowrap px-3 py-3">Our Selling (₹)</th>
                        <th className="w-[11%] whitespace-nowrap px-3 py-3">Farmer Benefit</th>
                        <th className="w-[11%] whitespace-nowrap px-3 py-3">Cust Savings</th>
                        <th className="w-[8%] whitespace-nowrap px-3 py-3">Est. Margin</th>
                        <th className="w-[8%] whitespace-nowrap px-3 py-3">Status</th>
                        <th className="w-[5%] whitespace-nowrap px-3 py-3 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {workspacePagination.items.map((row) => {
                        const draft = proposalDrafts[row.product_id] ?? {
                          farmer_purchase_price: "",
                          customer_selling_price: "",
                          effective_date: todayISO(),
                          is_override: false,
                          override_reason: "",
                          dirty: false,
                        };
                        const mp = row.latest_market_price;
                        const preview =
                          draft.farmer_purchase_price !== "" && draft.customer_selling_price !== ""
                            ? computeLiveMarginPreview({
                                purchasePrice: Number(draft.farmer_purchase_price),
                                sellingPrice: Number(draft.customer_selling_price),
                                operatingCost: Number(row.rule.estimated_operating_cost_per_unit),
                                wastagePercent: Number(row.rule.estimated_wastage_percent),
                                minMarginPercent: Number(row.rule.min_margin_percent),
                                farmerExistingPrice: mp ? Number(mp.farmer_existing_price) : null,
                                customerExistingPrice: mp
                                  ? Number(mp.customer_existing_price)
                                  : null,
                              })
                            : null;

                        const hasMarginAlert =
                          preview && (preview.isNegativeMargin || preview.isBelowMinMargin);

                        return (
                          <tr
                            key={row.product_id}
                            className={cn(
                              "transition-colors hover:bg-muted/30",
                              hasMarginAlert ? "bg-destructive/5" : undefined,
                            )}
                          >
                            <td className="px-4 py-3 align-middle">
                              <Link
                                href={`/admin/products/${row.product_id}`}
                                className="font-medium text-primary hover:underline"
                              >
                                {row.product_name}
                              </Link>
                              <div className="text-xs text-muted-foreground">
                                {row.product_code} / {row.base_unit}
                                {row.farmer_availability_count > 0
                                  ? ` · ${row.farmer_availability_count} ${row.farmer_availability_count === 1 ? "offer" : "offers"}${row.latest_farmer_expected_price ? ` (ask ${formatMoney(Number(row.latest_farmer_expected_price))})` : ""}`
                                  : ""}
                              </div>
                            </td>
                            <td className="px-3 py-3 align-middle tabular-nums text-muted-foreground">
                              {mp ? `₹${mp.farmer_existing_price}` : "—"}
                            </td>
                            <td className="px-3 py-3 align-middle tabular-nums text-muted-foreground">
                              {mp ? `₹${mp.mandi_wholesale_price}` : "—"}
                            </td>
                            <td className="px-3 py-3 align-middle tabular-nums text-muted-foreground">
                              {mp ? `₹${mp.customer_existing_price}` : "—"}
                            </td>
                            <td className="px-3 py-3 align-middle">
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                disabled={!canManage}
                                value={draft.farmer_purchase_price}
                                onChange={(e) =>
                                  setProposalDrafts((prev) => ({
                                    ...prev,
                                    [row.product_id]: {
                                      ...draft,
                                      farmer_purchase_price: e.target.value,
                                      dirty: true,
                                    },
                                  }))
                                }
                                className="w-full tabular-nums"
                              />
                            </td>
                            <td className="px-3 py-3 align-middle">
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                disabled={!canManage}
                                value={draft.customer_selling_price}
                                onChange={(e) =>
                                  setProposalDrafts((prev) => ({
                                    ...prev,
                                    [row.product_id]: {
                                      ...draft,
                                      customer_selling_price: e.target.value,
                                      dirty: true,
                                    },
                                  }))
                                }
                                className="w-full tabular-nums"
                              />
                            </td>
                            <td className="px-3 py-3 align-middle tabular-nums text-foreground">
                              {preview?.farmerBenefitRs !== null && preview?.farmerBenefitRs !== undefined
                                ? `${formatMoney(preview.farmerBenefitRs)} (${formatPct(preview.farmerBenefitPercent ?? 0)})`
                                : "—"}
                            </td>
                            <td className="px-3 py-3 align-middle tabular-nums text-foreground">
                              {preview?.customerSavingsRs !== null &&
                              preview?.customerSavingsRs !== undefined
                                ? `${formatMoney(preview.customerSavingsRs)} (${formatPct(preview.customerSavingsPercent ?? 0)})`
                                : "—"}
                            </td>
                            <td className="px-3 py-3 align-middle">
                              {preview && preview.contributionMarginPercent !== null ? (
                                <StatusBadge
                                  variant={hasMarginAlert ? "destructive" : "success"}
                                  className="tabular-nums"
                                >
                                  {preview.contributionMarginPercent}%
                                </StatusBadge>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-3 py-3 align-middle">
                              <div className="space-y-1.5">
                                {row.pending_price ? (
                                  <StatusBadge variant="warning">Pending</StatusBadge>
                                ) : row.current_price ? (
                                  <StatusBadge variant="default">Approved</StatusBadge>
                                ) : (
                                  <StatusBadge variant="neutral">Unpriced</StatusBadge>
                                )}
                                {draft.dirty && canManage ? (
                                  <div className="flex flex-col gap-1">
                                    <div className="flex items-center justify-between gap-1">
                                      <label className="flex items-center gap-1 text-xs text-muted-foreground">
                                        <input
                                          type="checkbox"
                                          checked={draft.is_override}
                                          onChange={(e) =>
                                            setProposalDrafts((prev) => ({
                                              ...prev,
                                              [row.product_id]: {
                                                ...draft,
                                                is_override: e.target.checked,
                                              },
                                            }))
                                          }
                                        />
                                        Override
                                      </label>
                                      <button
                                        type="button"
                                        onClick={() => resetProposalRow(row)}
                                        title={`Revert changes for ${row.product_name}`}
                                        aria-label={`Revert changes for ${row.product_name}`}
                                        className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    </div>
                                    {draft.is_override ? (
                                      <Input
                                        placeholder="Reason"
                                        value={draft.override_reason}
                                        onChange={(e) =>
                                          setProposalDrafts((prev) => ({
                                            ...prev,
                                            [row.product_id]: {
                                              ...draft,
                                              override_reason: e.target.value,
                                            },
                                          }))
                                        }
                                        className="h-7 w-full text-xs"
                                      />
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-center align-middle">
                              <div className="flex justify-center">
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 rounded-lg"
                                      aria-label={`Actions for ${row.product_name}`}
                                    >
                                      <MoreVertical className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-40">
                                    {canManage ? (
                                      <DropdownMenuItem
                                        className="cursor-pointer"
                                        onSelect={() =>
                                          setEditingRule({
                                            productId: row.product_id,
                                            productName: row.product_name,
                                            target_farmer_benefit_rs:
                                              row.rule.target_farmer_benefit_rs,
                                            target_customer_discount_rs:
                                              row.rule.target_customer_discount_rs,
                                            estimated_operating_cost_per_unit:
                                              row.rule.estimated_operating_cost_per_unit,
                                            estimated_wastage_percent:
                                              row.rule.estimated_wastage_percent,
                                            min_margin_percent: row.rule.min_margin_percent,
                                          })
                                        }
                                      >
                                        <SlidersHorizontal className="h-3.5 w-3.5" />
                                        Rule
                                      </DropdownMenuItem>
                                    ) : null}
                                    {canManage && row.suggestion ? (
                                      <DropdownMenuItem
                                        className="cursor-pointer"
                                        onSelect={() => applySuggestionForRow(row)}
                                      >
                                        <Sparkles className="h-3.5 w-3.5" />
                                        Suggest
                                      </DropdownMenuItem>
                                    ) : null}
                                    {canApprove && row.pending_price ? (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          className="cursor-pointer text-primary focus:text-primary"
                                          onSelect={() =>
                                            decideMutation.mutate({
                                              priceId: row.pending_price!.id,
                                              action: "approve",
                                            })
                                          }
                                        >
                                          <CheckCircle2 className="h-3.5 w-3.5" />
                                          Approve
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                          className="cursor-pointer text-destructive focus:text-destructive"
                                          onSelect={() =>
                                            decideMutation.mutate({
                                              priceId: row.pending_price!.id,
                                              action: "reject",
                                            })
                                          }
                                        >
                                          <XCircle className="h-3.5 w-3.5" />
                                          Reject
                                        </DropdownMenuItem>
                                      </>
                                    ) : null}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </CardContent>
                <Pagination
                  className="border-t border-border"
                  page={workspacePagination.page}
                  totalPages={workspacePagination.totalPages}
                  totalItems={workspacePagination.totalItems}
                  pageSize={workspacePageSize}
                  onPageChange={setWorkspacePage}
                  onPageSizeChange={(nextSize) => {
                    setWorkspacePageSize(nextSize);
                    setWorkspacePage(1);
                  }}
                />
            </>
          ) : null}

          {activeTab === "history" && historySubTab === "prices" ? (
            <>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[900px] table-fixed border-collapse text-left text-[13px]">
                  <thead className="border-b bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="w-[11%] whitespace-nowrap px-4 py-3">Effective Date</th>
                      <th className="w-[11%] whitespace-nowrap px-4 py-3">Product ID</th>
                      <th className="w-[20%] whitespace-nowrap px-4 py-3">Product</th>
                      <th className="w-[11%] whitespace-nowrap px-4 py-3">Purchase Price</th>
                      <th className="w-[11%] whitespace-nowrap px-4 py-3">Selling Price</th>
                      <th className="w-[9%] whitespace-nowrap px-4 py-3">Margin</th>
                      <th className="w-[14%] whitespace-nowrap px-4 py-3">Status</th>
                      <th className="w-[13%] whitespace-nowrap px-4 py-3">Notes / Override</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {(historyQuery.data?.data ?? []).map((item) => {
                      const rawStatus = (item.price.approval_status ?? "approved").toLowerCase();
                      const statusVariant =
                        rawStatus === "approved"
                          ? "success"
                          : rawStatus === "rejected"
                            ? "destructive"
                            : rawStatus.includes("pending")
                              ? "warning"
                              : "neutral";
                      return (
                        <tr key={item.price.id} className="transition-colors hover:bg-muted/30">
                          <td className="px-4 py-3 tabular-nums text-muted-foreground">
                            {item.price.effective_date}
                          </td>
                          <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                            {item.product_code}
                          </td>
                          <td className="truncate px-4 py-3 font-medium text-foreground">
                            {item.product_name}
                          </td>
                          <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                            {item.price.farmer_purchase_price !== null
                              ? `₹${item.price.farmer_purchase_price}`
                              : "—"}
                          </td>
                          <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                            ₹{item.price.customer_selling_price}
                          </td>
                          <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                            {item.price.contribution_margin_percent !== null &&
                            item.price.contribution_margin_percent !== undefined
                              ? `${item.price.contribution_margin_percent}%`
                              : "—"}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <StatusBadge variant={statusVariant} className="capitalize">
                                {rawStatus.replace(/_/g, " ")}
                              </StatusBadge>
                              {item.price.is_current ? (
                                <StatusBadge variant="default">Current</StatusBadge>
                              ) : null}
                            </div>
                          </td>
                          <td
                            className="truncate px-4 py-3 text-muted-foreground"
                            title={item.price.override_reason ?? undefined}
                          >
                            {item.price.override_reason ?? "—"}
                          </td>
                        </tr>
                      );
                    })}
                    {!historyQuery.isLoading && (historyQuery.data?.data ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                          No price history entries recorded yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </CardContent>
              {historyQuery.data?.meta ? (
                <Pagination
                  className="border-t border-border"
                  page={historyQuery.data.meta.page}
                  totalPages={historyQuery.data.meta.total_pages}
                  totalItems={historyQuery.data.meta.total_items}
                  pageSize={historyPageSize}
                  onPageChange={setHistoryPage}
                  onPageSizeChange={(nextSize) => {
                    setHistoryPageSize(nextSize);
                    setHistoryPage(1);
                  }}
                />
              ) : null}
            </>
          ) : null}
          {activeTab === "history" && historySubTab === "market" ? (
            <>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[900px] table-fixed border-collapse text-left text-[13px]">
                  <thead className="border-b bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="w-[11%] whitespace-nowrap px-4 py-3">Date</th>
                      <th className="w-[11%] whitespace-nowrap px-4 py-3">Product ID</th>
                      <th className="w-[20%] whitespace-nowrap px-4 py-3">Product</th>
                      <th className="w-[13%] whitespace-nowrap px-4 py-3">Farmer Rate</th>
                      <th className="w-[13%] whitespace-nowrap px-4 py-3">Mandi Rate</th>
                      <th className="w-[13%] whitespace-nowrap px-4 py-3">Customer Rate</th>
                      <th className="w-[19%] whitespace-nowrap px-4 py-3">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {(marketRatesQuery.data?.data ?? []).map((item) => (
                      <tr key={item.id} className="transition-colors hover:bg-muted/30">
                        <td className="px-4 py-3 tabular-nums text-muted-foreground">
                          {item.price_date}
                        </td>
                        <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                          {item.product_code}
                        </td>
                        <td className="truncate px-4 py-3 font-medium text-foreground">
                          {item.product_name}
                        </td>
                        <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                          ₹{item.farmer_existing_price}
                        </td>
                        <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                          ₹{item.mandi_wholesale_price}
                        </td>
                        <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                          ₹{item.customer_existing_price}
                        </td>
                        <td className="truncate px-4 py-3 text-muted-foreground">
                          {item.market_name}
                        </td>
                      </tr>
                    ))}
                    {!marketRatesQuery.isLoading &&
                    (marketRatesQuery.data?.data ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                          No daily market rates recorded yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </CardContent>
              {marketRatesQuery.data?.meta ? (
                <Pagination
                  className="border-t border-border"
                  page={marketRatesQuery.data.meta.page}
                  totalPages={marketRatesQuery.data.meta.total_pages}
                  totalItems={marketRatesQuery.data.meta.total_items}
                  pageSize={marketHistoryPageSize}
                  onPageChange={setMarketHistoryPage}
                  onPageSizeChange={(nextSize) => {
                    setMarketHistoryPageSize(nextSize);
                    setMarketHistoryPage(1);
                  }}
                />
              ) : null}
            </>
          ) : null}
          </Card>

          <Dialog open={importCsvOpen} onOpenChange={setImportCsvOpen}>
            <DialogContent className="max-w-xl">
              <DialogHeader>
                <DialogTitle>Import Daily Market Rates via CSV</DialogTitle>
                <DialogDescription>
                  Required columns: product_code, farmer_rate, mandi_rate, customer_rate. Optional:
                  market_name. Loaded rows are staged in the table until you click Save Market Rates.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) setImportCsvText(await file.text());
                  }}
                  className="text-xs"
                />
                <textarea
                  rows={6}
                  value={importCsvText}
                  onChange={(e) => setImportCsvText(e.target.value)}
                  className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs"
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setImportCsvOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleImportMarketCsv}>Apply to Table</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </AppShell>
    </RouteGuard>
  );
}
