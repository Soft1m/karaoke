"use client";
import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * The root layout is not re-rendered on client-side navigation, so the <html data-design> chosen on the
 * server would go stale. Staff pages (except the live stage) use the plain "admin" look, the rest the player look.
 * Keep this rule in step with src/lib/supabase/middleware.ts.
 */
export function designFor(pathname: string) {
  const staff = pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/design-preview/admin");
  const stage = pathname === "/admin/stage" || pathname.startsWith("/admin/stage/");
  return staff && !stage ? "admin" : "F";
}

export function DesignSync() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    document.documentElement.dataset.design = designFor(pathname);
  }, [pathname]);
  return null;
}
