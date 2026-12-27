import * as React from "react";

import { cn } from "@/lib/utils";

interface AerostateLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
  interactive?: boolean;
}

export function AerostateLogo({
  size = "md",
  className,
  interactive = true,
}: AerostateLogoProps) {
  const sizeClass =
    size === "sm"
      ? "aerostate-logo-sm"
      : size === "lg"
        ? "aerostate-logo-lg"
        : "aerostate-logo-md";

  return (
    <div
      className={cn(
        "aerostate-logo-mark",
        sizeClass,
        interactive && "interactive",
        className,
      )}
      aria-label="Aerostate Lab Logo"
    >
      <div className="aerostate-logo-block block-top-left" />
      <div className="aerostate-logo-block block-bottom-right" />
      <div className="aerostate-logo-block block-bottom-left" />
    </div>
  );
}
