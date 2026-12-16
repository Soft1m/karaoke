"use client";
/** DESIGN PREVIEW SCAFFOLDING — applies ?design=A|B|C to <html data-design>. Remove before shipping. */
import { useEffect } from "react";
import { useSearchParams } from "next/navigation";

export function DesignSwitcher() {
  const params = useSearchParams();
  const design = params.get("design");
  useEffect(() => {
    const root = document.documentElement;
    if (design) root.dataset.design = design;
    else root.dataset.design = "F"; // test build: F is the default look
  }, [design]);
  return null;
}
