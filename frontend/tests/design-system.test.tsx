import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

describe("Design System Components", () => {
  it("renders Button and StatusBadge", () => {
    render(
      <div>
        <Button>Save Order</Button>
        <StatusBadge variant="success">Verified</StatusBadge>
      </div>,
    );
    expect(screen.getByRole("button", { name: "Save Order" })).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
  });

  it("renders EmptyState and ErrorState", () => {
    render(
      <div>
        <EmptyState title="No Lots" description="Add produce lots." />
        <ErrorState message="Failed to fetch" />
      </div>,
    );
    expect(screen.getByText("No Lots")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Failed to fetch");
  });

  it("renders DataTable rows", () => {
    render(
      <DataTable
        columns={[
          { key: "name", header: "Produce", render: (r) => r.name },
          { key: "unit", header: "Unit", render: (r) => r.unit },
        ]}
        data={[{ id: "1", name: "Tomato", unit: "kg" }]}
        rowKey={(r) => r.id}
      />,
    );
    expect(screen.getByText("Tomato")).toBeInTheDocument();
    expect(screen.getByText("kg")).toBeInTheDocument();
  });
});
