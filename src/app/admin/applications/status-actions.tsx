"use client";
import { useEffect, useState, useTransition } from "react";
import { format } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { cn } from "@/components/ui";
import { setApplicationStatusAction } from "./actions";

const ANNOUNCE = "admin-apps:announce";

/**
 * Approve / Reject keys for a pending row. They sit above the row's stretched link (relative z-10).
 * On success the server re-renders the table (the row's badge changes or the row leaves the "pending" filter),
 * so the result is announced by <StatusAnnouncer> at page level, which outlives the row.
 */
export function StatusActions({ id, name, t }: { id: string; name: string; t: Dictionary["adminApps"] }) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"approved" | "rejected" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (status: "approved" | "rejected") => {
    setError(null);
    setBusy(status);
    start(async () => {
      const res = await setApplicationStatusAction(id, status).catch(() => ({ ok: false as const, code: "generic" as const }));
      if (res.ok) {
        window.dispatchEvent(new CustomEvent(ANNOUNCE, { detail: format(status === "approved" ? t.approvedMsg : t.rejectedMsg, { name }) }));
      } else {
        setError(res.code === "eventFull" ? t.errors.eventFull : t.statusFailed);
      }
      setBusy(null);
    });
  };

  const key =
    "inline-flex h-9 items-center justify-center rounded-md border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 max-sm:h-11 max-sm:min-w-[44px]";
  return (
    <div className="relative z-10 mt-2 space-y-1.5">
      <div role="group" aria-label={format(t.decisionFor, { name })} aria-busy={pending || undefined} className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => run("approved")}
          disabled={pending}
          className={cn(key, "border-success/50 bg-success/10 text-success hover:bg-success/20")}
        >
          {busy === "approved" ? t.approving : t.approve}
        </button>
        <button
          type="button"
          onClick={() => run("rejected")}
          disabled={pending}
          className={cn(key, "border-danger/40 bg-surface text-danger hover:bg-danger/10")}
        >
          {busy === "rejected" ? t.rejecting : t.reject}
        </button>
      </div>
      {error && (
        <p role="alert" className="max-w-56 whitespace-normal text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Polite live region for the inline status changes; also visible as a short confirmation line. */
export function StatusAnnouncer() {
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const on = (e: Event) => setMsg((e as CustomEvent<string>).detail);
    window.addEventListener(ANNOUNCE, on);
    return () => window.removeEventListener(ANNOUNCE, on);
  }, []);
  return (
    <p role="status" aria-live="polite" className={cn("text-sm font-medium text-success", !msg && "sr-only")}>
      {msg}
    </p>
  );
}
