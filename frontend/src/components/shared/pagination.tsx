import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export const DEFAULT_PAGE_SIZE = 10;

export function paginateRows<T>(rows: T[], page: number, pageSize = DEFAULT_PAGE_SIZE) {
  const list = Array.isArray(rows) ? rows : [];
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startOffset = (safePage - 1) * pageSize;
  return {
    items: list.slice(startOffset, startOffset + pageSize),
    page: safePage,
    totalPages,
    totalItems: list.length,
    startIdx: list.length === 0 ? 0 : startOffset + 1,
    endIdx: Math.min(startOffset + pageSize, list.length),
  };
}

interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems?: number;
  pageSize?: number;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}

/**
 * Pagination bar extracted from ASL-Eats (`PaginationBar.jsx` + `paginationBar.css`),
 * adapted to ASL FarmLink's semantic Tailwind design tokens.
 */
export function Pagination({
  page,
  totalPages,
  onPageChange,
  totalItems,
  pageSize = DEFAULT_PAGE_SIZE,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50],
  className,
}: PaginationProps) {
  const safeTotal = Math.max(1, totalPages);
  const hasCounts = typeof totalItems === "number";

  if (hasCounts && totalItems <= 0) {
    return null;
  }

  const startItem = hasCounts ? (page - 1) * pageSize + 1 : 0;
  const endItem = hasCounts ? Math.min(page * pageSize, totalItems) : 0;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-t border-border bg-muted/40 px-4 py-3 text-[12.5px] text-muted-foreground print:hidden",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-3.5">
        {hasCounts ? (
          <span className="tabular-nums">
            Showing{" "}
            <strong className="font-semibold text-foreground">
              {startItem}–{endItem}
            </strong>{" "}
            of <strong className="font-semibold text-foreground">{totalItems}</strong>
          </span>
        ) : null}

        {onPageSizeChange ? (
          <label className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium">
            <span>Rows:</span>
            <Select
              value={String(pageSize)}
              onValueChange={(value) => onPageSizeChange(Number(value))}
            >
              <SelectTrigger
                aria-label="Rows per page"
                className="h-[30px] w-[68px] shrink-0 rounded-md px-2 text-xs font-medium"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((opt) => (
                  <SelectItem key={opt} value={String(opt)}>
                    {opt}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        ) : null}
      </div>

      <div className="flex items-center gap-2 whitespace-nowrap">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-[30px] rounded-md px-3 text-xs"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Prev
        </Button>
        <span className="px-1 font-bold tabular-nums text-foreground">
          Page {page} of {safeTotal}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-[30px] rounded-md px-3 text-xs"
          disabled={page >= safeTotal}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
