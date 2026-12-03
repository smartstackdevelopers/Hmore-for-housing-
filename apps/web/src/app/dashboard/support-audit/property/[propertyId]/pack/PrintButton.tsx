"use client";

import { btnPrimary } from "@/components/ui/primitives";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={btnPrimary}>
      Print / save as PDF
    </button>
  );
}
