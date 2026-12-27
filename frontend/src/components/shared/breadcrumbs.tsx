"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";

const LABEL_MAP: Record<string, string> = {
  admin: "Admin ERP",
  system: "System Health",
  operations: "Operations & Staff",
  warehouse: "Warehouse",
  customer: "Customer Portal",
  customers: "Customers",
  farmer: "Farmer Portal",
  farmers: "Farmers",
  new: "New",
  edit: "Edit",
  driver: "Driver Portal",
  roles: "Roles & Permissions",
  products: "Products",
  pricing: "Pricing",
  orders: "Customer Orders",
  procurement: "Procurement",
  "purchase-orders": "Purchase Orders",
  automation: "Automation",
  whatsapp: "WhatsApp Inbox",
  summary: "Daily Summary",
  categories: "Categories",
  settings: "Company Settings",
  login: "Sign In",
};

export function Breadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
      <Link
        href="/"
        className="flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
      >
        <Home className="h-3.5 w-3.5" />
        <span className="sr-only sm:not-sr-only">Home</span>
      </Link>
      {segments.map((segment, index) => {
        const href = `/${segments.slice(0, index + 1).join("/")}`;
        const isLast = index === segments.length - 1;
        const label =
          LABEL_MAP[segment] ??
          segment.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

        return (
          <React.Fragment key={href}>
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            {isLast ? (
              <span className="font-medium text-foreground">{label}</span>
            ) : (
              <Link
                href={href}
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                {label}
              </Link>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
