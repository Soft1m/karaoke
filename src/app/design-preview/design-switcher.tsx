"use client";
/** DESIGN PREVIEW SCAFFOLDING — applies ?design=A|B|C to <html data-design>. Remove before shipping. */
import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { designFor } from "@/components/layout/design-sync";

export function DesignSwitcher() {
  const params = useSearchParams();
  const pathname = usePathname();
  const design = params.get("design");
  useEffect(() => {
    // Without ?design= follow the site rule (admin previews get the plain staff look, the rest F).
    document.documentElement.dataset.design = design || designFor(pathname);
  }, [design, pathname]);
  return null;
}
