"use client";
import { useEffect, useRef, useState } from "react";
import { format } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { cn } from "@/components/ui";
import { useAdminAction } from "../use-admin-action";
import { setApplicationStatusAction } from "./actions";

const ANNOUNCE = "admin-apps:announce";
type Message = { text: string; failed?: boolean };
const announce = (detail: Message) => window.dispatchEvent(new CustomEvent<Message>(ANNOUNCE, { detail }));

/**
 * Approve / Reject keys for a pending row. They sit above the row's stretched link (relative z-10).
 * On success the server re-renders the table (the row's badge changes or the row leaves the "pending" filter),
 * so the result is announced by <StatusAnnouncer> at page level, which outlives the row.
 */
export function StatusActions({ id, name, t }: { id: string; name: string; t: Dictionary["adminApps"] }) {
  const { pending, run } = useAdminAction();
  const [busy, setBusy] = useState<"approved" | "rejected" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = (status: "approved" | "rejected") => {
    setError(null);
    setBusy(status);
    run(async () => {
      const res = await setApplicationStatusAction(id, status).catch(() => ({ ok: false as const, code: "generic" as const }));
      if (res.ok) {
        announce({ text: format(status === "approved" ? t.approvedMsg : t.rejectedMsg, { name }) });
      } else if (res.code === "changed") {
        announce({ text: format(t.statusChanged, { name }), failed: true }); // the refreshed row has no keys left
      } else {
        setError(t.statusFailed);
      }
      setBusy(null);
      return res;
    });
  };

  const key =
    "inline-flex h-9 items-center justify-center rounded-md border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 max-sm:h-11 max-sm:min-w-[44px]";
  return (
    <div className="relative z-10 mt-2 space-y-1.5">
      <div role="group" aria-label={format(t.decisionFor, { name })} aria-busy={pending || undefined} className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => decide("approved")}
          disabled={pending}
          className={cn(key, "border-success/50 bg-success/10 text-success hover:bg-success/20")}
        >
          {busy === "approved" ? t.approving : t.approve}
        </button>
        <button
          type="button"
          onClick={() => decide("rejected")}
          disabled={pending}
          className={cn(key, "border-danger/40 bg-surface text-danger hover:bg-danger/10")}
        >
          {busy === "rejected" ? t.rejecting : t.reject}
        </button>
      </div>
      {error && (
        <p role="alert" className="max-w-56 whitespace-normal text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Polite live region for the inline status changes; also visible as a short confirmation line. */
export function StatusAnnouncer() {
  const [msg, setMsg] = useState<Message>({ text: "" });
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const on = (e: Event) => {
      setMsg((e as CustomEvent<Message>).detail);
      // The pressed key goes away with its row; without this a keyboard user is thrown back to the top of the page.
      if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
    };
    window.addEventListener(ANNOUNCE, on);
    return () => window.removeEventListener(ANNOUNCE, on);
  }, []);
  return (
    <p ref={ref} tabIndex={-1} role="status" aria-live="polite" className={cn("rounded-sm text-sm font-medium", msg.failed ? "text-danger" : "text-success", !msg.text && "sr-only")}>
      {msg.text}
    </p>
  );
}
