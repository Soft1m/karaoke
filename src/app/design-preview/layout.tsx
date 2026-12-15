/** DESIGN PREVIEW SCAFFOLDING — static previews of logged-in/admin screens. Remove before shipping. */
import type { Metadata } from "next";
import { Suspense } from "react";
import { DesignSwitcher } from "./design-switcher";

export const metadata: Metadata = { title: "Design preview", robots: { index: false, follow: false } };

export default function DesignPreviewLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense>
        <DesignSwitcher />
      </Suspense>
      {children}
    </>
  );
}
