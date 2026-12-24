import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui";

/**
 * Building blocks for the dense staff tables (applications, users, logs).
 * Sorting is done on the server through ?sort=&dir= links, so it works without JavaScript and survives refreshes.
 */
export type SortDir = "asc" | "desc";

export function readSort<T extends string>(sort: string | undefined, dir: string | undefined, allowed: readonly T[], fallback: [T, SortDir]) {
  const col = (allowed as readonly string[]).includes(sort ?? "") ? (sort as T) : fallback[0];
  const d: SortDir = dir === "asc" || dir === "desc" ? dir : col === fallback[0] ? fallback[1] : "asc";
  return { col, dir: d };
}

export function compareBy<T>(dir: SortDir, ...keys: ((row: T) => string | number)[]) {
  const m = dir === "asc" ? 1 : -1;
  return (a: T, b: T) => {
    for (const key of keys) {
      const x = key(a);
      const y = key(b);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: "base" });
      if (c) return c * m;
    }
    return 0;
  };
}

export function SortHeader({
  label,
  col,
  current,
  dir,
  href,
  className,
  defaultDir = "asc",
}: {
  label: string;
  col: string;
  current: string;
  dir: SortDir;
  /** Builds the link for a column + direction, keeping the page's other filters. */
  href: (col: string, dir: SortDir) => string;
  className?: string;
  defaultDir?: SortDir;
}) {
  const active = current === col;
  const next: SortDir = active ? (dir === "asc" ? "desc" : "asc") : defaultDir;
  return (
    <th scope="col" aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined} className={cn("px-3 py-2.5 font-semibold", className)}>
      <Link href={href(col, next)} scroll={false} className={cn("inline-flex items-center gap-1 hover:text-text", active && "text-text")}>
        {label}
        <span aria-hidden className={cn("text-[0.625rem]", !active && "opacity-70")}>
          {active ? (dir === "asc" ? "▲" : "▼") : "▲▼"}
        </span>
      </Link>
    </th>
  );
}

export function DataTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("admin-table relative overflow-x-auto rounded-lg border border-border bg-surface", className)}>
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  );
}

export const theadClass = "bg-surface-2 text-left text-xs uppercase tracking-wide text-muted";
/** Whole row is clickable through a stretched link in its first cell (keeps one tab stop per row). */
export const rowClass = "relative border-t border-border align-middle transition-colors hover:bg-accent/5 focus-within:bg-accent/5";
export const stretchedLink = "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent";

/**
 * GET search form: ?q= goes to the server, so it combines with the page's sort and filter params
 * (passed as `keep`, rendered as hidden inputs). The clear link drops only q.
 */
export function SearchBox({
  q,
  placeholder,
  keep,
  clearHref,
  t,
  className,
}: {
  q: string;
  placeholder: string;
  keep: Record<string, string | undefined>;
  clearHref: string;
  t: { search: string; clearSearch: string };
  className?: string;
}) {
  return (
    <form role="search" className={cn("flex items-center gap-2", className)}>
      {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <div className="relative min-w-0 flex-1">
        <svg aria-hidden viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
          <circle cx="10.5" cy="10.5" r="6" />
          <path d="M15 15l5.5 5.5" />
        </svg>
        <input
          name="q"
          type="search"
          defaultValue={q}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={60}
          className={cn(
            "h-11 w-full rounded-md border border-border-strong bg-surface pl-9 text-sm text-text placeholder:text-muted focus:border-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent/35 [&::-webkit-search-cancel-button]:hidden",
            q ? "pr-11" : "pr-3",
          )}
        />
        {q && (
          <Link
            href={clearHref}
            scroll={false}
            aria-label={t.clearSearch}
            title={t.clearSearch}
            className="absolute right-0 top-0 my-0! inline-flex size-11 items-center justify-center rounded-md text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
          >
            <svg aria-hidden viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </Link>
        )}
      </div>
      <button type="submit" className="btn btn-secondary inline-flex h-11 shrink-0 items-center rounded-md border border-border-strong bg-surface-2 px-3 text-sm font-medium hover:border-accent hover:text-accent">
        {t.search}
      </button>
    </form>
  );
}

/** Empty table / empty filter result. With `resetHref` it offers to drop the active filters and search. */
export function EmptyState({ title, body, resetHref, resetLabel, children }: { title: string; body?: string; resetHref?: string; resetLabel?: string; children?: ReactNode }) {
  return (
    <div role="status" className="rounded-lg border border-dashed border-border-strong bg-surface px-5 py-8 text-center">
      <p className="font-semibold">{title}</p>
      {body && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{body}</p>}
      {(resetHref || children) && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {resetHref && (
            <Link href={resetHref} scroll={false} className="my-0! inline-flex h-11 items-center rounded-md border border-border-strong bg-surface-2 px-4 text-sm font-medium hover:border-accent hover:text-accent">
              {resetLabel}
            </Link>
          )}
          {children}
        </div>
      )}
    </div>
  );
}

/** Filter chip with an optional count (e.g. "Pending 3"). */
export function FilterChip({ href, active, label, count }: { href: string; active: boolean; label: string; count?: number }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      data-active={active || undefined}
      className={cn(
        "hw-chip inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm",
        active ? "border-accent bg-accent/10 font-medium text-accent" : "border-border text-muted hover:text-text",
      )}
    >
      {label}
      {count !== undefined && <span className={cn("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-surface" : "bg-surface-2")}>{count}</span>}
    </Link>
  );
}
