/** Shown the moment a link is pressed, until the server sends the page. */
export function PageSkeleton() {
  return (
    <div role="status" className="mx-auto max-w-3xl space-y-4 motion-safe:animate-pulse">
      <span className="sr-only">…</span>
      <div aria-hidden className="h-9 w-1/2 rounded-md bg-surface" />
      <div aria-hidden className="card h-40 rounded-lg border border-border bg-surface/90" />
      <div aria-hidden className="card h-24 rounded-lg border border-border bg-surface/90" />
    </div>
  );
}
