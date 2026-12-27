import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import AutomationSettingsPage from "@/app/admin/automation/settings/page";
import AdminWhatsAppInboxPage from "@/app/admin/automation/whatsapp/page";
import FarmerPortalOrdersPage from "@/app/farmer/page";
import { ToastProvider } from "@/components/ui/toast";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/farmer",
}));

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    isLoading: false,
    isAuthenticated: true,
    user: { id: "u1", full_name: "Farmer", account_category: "farmer" },
    hasPermission: () => true,
    logout: vi.fn(),
  }),
}));

vi.mock("@/components/shared/route-guard", () => ({
  RouteGuard: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/layouts/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/services/whatsapp.service", () => ({
  farmerPortalService: {
    listPurchaseOrders: vi.fn().mockResolvedValue([]),
  },
  whatsappService: {
    listConversations: vi.fn().mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, page_size: 50, total_items: 0, total_pages: 1 },
    }),
    listTriggers: vi.fn().mockResolvedValue([
      {
        trigger_key: "po_created",
        name: "Farmer Purchase Order Created",
        description: "Send PO request",
        is_enabled: true,
        template_name: "asl_farmer_po_request",
        updated_at: null,
      },
    ]),
  },
}));

describe("Farmer Portal & WhatsApp Integration (MVP) UI", () => {
  it("renders bilingual Farmer Portal Purchase Orders page", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <FarmerPortalOrdersPage />
      </QueryClientProvider>
    );
    expect(screen.getByText("ASL FarmLink")).toBeInTheDocument();
  });

  it("renders Admin WhatsApp Inbox and Automation Settings", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <AdminWhatsAppInboxPage />
          <AutomationSettingsPage />
        </ToastProvider>
      </QueryClientProvider>
    );
    expect(screen.getByText("WhatsApp Communication Inbox")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Automation Settings" })).toBeInTheDocument();
    expect(await screen.findByText("Farmer Purchase Order Created")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Farmer\s*1/i })).toBeInTheDocument();
  });
});
