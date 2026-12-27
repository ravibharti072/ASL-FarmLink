import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Boxes,
  Building2,
  IndianRupee,
  LayoutDashboard,
  MessageSquare,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Sprout,
  Truck,
  Users,
  Wallet,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  enabled?: boolean;
  requiredPermission?: string;
  allowedCategories?: string[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const ADMIN_NAVIGATION: NavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        title: "Dashboard",
        href: "/admin",
        icon: LayoutDashboard,
        enabled: true,
        allowedCategories: ["platform_admin", "internal_staff"],
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        title: "Customer Orders",
        href: "/admin/orders",
        icon: ShoppingCart,
        enabled: true,
        requiredPermission: "orders.read",
      },
      {
        title: "Procurement",
        href: "/admin/procurement",
        icon: Sprout,
        enabled: true,
        requiredPermission: "procurement.read",
      },
      {
        title: "Warehouse",
        href: "/admin/warehouse",
        icon: Boxes,
        enabled: true,
        requiredPermission: "inventory.read",
      },
      {
        title: "Packaging",
        href: "/admin/warehouse/packaging",
        icon: Package,
        enabled: true,
        requiredPermission: "inventory.read",
      },
      {
        title: "Packing Tasks",
        href: "/admin/packing",
        icon: Boxes,
        enabled: true,
        requiredPermission: "inventory.read",
      },
      {
        title: "Dispatch",
        href: "/admin/operations",
        icon: Truck,
        enabled: true,
        requiredPermission: "logistics.manage",
      },
    ],
  },
  {
    label: "Finance",
    items: [
      {
        title: "Invoices & GST",
        href: "/admin/finance/invoices",
        icon: Receipt,
        enabled: true,
        requiredPermission: "finance.read",
      },
      {
        title: "Farmer Payouts",
        href: "/admin/finance/payouts",
        icon: Wallet,
        enabled: true,
        requiredPermission: "finance.read",
      },
      {
        title: "Claims & Credit Notes",
        href: "/admin/finance/claims",
        icon: Receipt,
        enabled: true,
        requiredPermission: "finance.read",
      },
    ],
  },
  {
    label: "Catalog & Partners",
    items: [
      {
        title: "Farmers",
        href: "/admin/farmers",
        icon: Sprout,
        enabled: true,
        requiredPermission: "farmers.read",
      },
      {
        title: "Customers",
        href: "/admin/customers",
        icon: Building2,
        enabled: true,
        requiredPermission: "customers.read",
      },
      {
        title: "Products",
        href: "/admin/products",
        icon: Package,
        enabled: true,
        requiredPermission: "products.read",
      },
      {
        title: "Pricing",
        href: "/admin/pricing",
        icon: IndianRupee,
        enabled: true,
        requiredPermission: "pricing.read",
      },
    ],
  },
  {
    label: "Analytics",
    items: [
      {
        title: "Reports",
        href: "/admin/reports",
        icon: BarChart3,
        enabled: true,
        requiredPermission: "orders.read",
      },
    ],
  },
  {
    label: "Automation",
    items: [
      {
        title: "WhatsApp",
        href: "/admin/automation/whatsapp",
        icon: MessageSquare,
        enabled: true,
        requiredPermission: "automation.read",
      },
      {
        title: "Automation Settings",
        href: "/admin/automation/settings",
        icon: Settings,
        enabled: true,
        requiredPermission: "automation.manage",
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        title: "Employees",
        href: "/admin/employees",
        icon: Users,
        enabled: true,
        requiredPermission: "users.read",
      },
      {
        title: "Users",
        href: "/admin/users",
        icon: Users,
        enabled: true,
        requiredPermission: "users.read",
      },
      {
        title: "Settings",
        href: "/admin/settings",
        icon: Settings,
        enabled: true,
        requiredPermission: "settings.manage",
      },
    ],
  },
];
