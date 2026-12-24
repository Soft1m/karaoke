import Link from "next/link";
import { cloneElement, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/* ---------------------------------------------------------------- Button */
type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const variantClass: Record<Variant, string> = {
  primary:
    "btn-primary bg-accent text-inverse font-semibold not-disabled:hover:bg-accent-hover shadow-[var(--shadow-button)] disabled:bg-surface-2 disabled:text-muted disabled:shadow-none",
  secondary:
    "btn-secondary bg-surface-2 text-text font-medium border border-border-strong hover:border-accent hover:text-accent disabled:opacity-50",
  ghost: "btn-ghost text-muted hover:text-text hover:bg-surface-2 disabled:opacity-50",
  danger: "btn-danger bg-danger/10 text-danger border border-danger/40 hover:bg-danger/20 disabled:opacity-50",
};
const sizeClass: Record<Size, string> = {
  sm: "h-9 px-3 text-sm",
  md: "h-11 px-4 text-sm",
  lg: "h-12 px-6 text-base",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(
    "btn inline-flex items-center justify-center gap-2 rounded-[var(--radius-button)] transition-[color,background-color,border-color,box-shadow,translate] duration-150 select-none cursor-pointer disabled:cursor-not-allowed",
    variantClass[variant],
    sizeClass[size],
    extra,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

/* ---------------------------------------------------------------- Card */
export function Card({
  className,
  glow = false,
  ...props
}: ComponentProps<"div"> & { glow?: boolean }) {
  return (
    <div
      className={cn(
        "card rounded-lg border border-border bg-surface/90 shadow-[var(--shadow-card)] backdrop-blur-sm p-5 sm:p-6",
        glow && "border-accent/50 glow",
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cn("display-type text-lg", className)} {...props} />;
}

/* ---------------------------------------------------------------- Form */
const inputBase =
  "w-full rounded-md border border-border-strong bg-bg/60 px-3 text-text placeholder:text-muted transition-[border-color,box-shadow] focus:border-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent/35 aria-[invalid=true]:border-danger";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(inputBase, "h-11", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(inputBase, "min-h-24 py-2", className)} {...props} />;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  optionalLabel,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  optionalLabel?: string;
  children: ReactNode;
}) {
  // Tie the hint / error text to the control so screen readers announce it with the field (WCAG 1.3.1, 3.3.1).
  const describedBy = error ? `${htmlFor}-error` : hint ? `${htmlFor}-hint` : undefined;
  const control =
    describedBy && isValidElement(children)
      ? cloneElement(children as ReactElement<{ "aria-describedby"?: string }>, {
          "aria-describedby": [...new Set([...((children.props as { "aria-describedby"?: string })["aria-describedby"]?.split(" ") ?? []), describedBy])]
            .filter(Boolean)
            .join(" "),
        })
      : children;
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium">
        {label}
        {optionalLabel && <span className="ml-1.5 font-normal text-muted">({optionalLabel})</span>}
      </label>
      {control}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Checkbox({ label, className, ...props }: ComponentProps<"input"> & { label: string }) {
  return (
    <label className={cn("flex cursor-pointer items-center gap-3 py-1 text-sm", className)}>
      <input type="checkbox" className="size-5 accent-[var(--color-accent)]" {...props} />
      {label}
    </label>
  );
}

/* ---------------------------------------------------------------- Badge */
type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "violet";
const toneClass: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted border-border",
  accent: "bg-accent/10 text-accent border-accent/40",
  success: "bg-success/10 text-success border-success/40",
  warning: "bg-warning/10 text-warning border-warning/40",
  danger: "bg-danger/10 text-danger border-danger/40",
  violet: "bg-accent-2/15 text-accent-3 border-accent-2/40",
};

export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "badge inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        toneClass[tone],
        className,
      )}
      {...props}
    />
  );
}

/* ---------------------------------------------------------------- Layout helpers */
export function PageHeader({ title, count, children }: { title: string; /** Total shown after the title: "Applications · 2". */ count?: number; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <h1 className="display-type text-2xl sm:text-3xl">
        {title}
        {count !== undefined && <span className="page-count font-normal tabular-nums text-muted"> · {count}</span>}
      </h1>
      {children}
    </div>
  );
}

/** Section heading for lists (queue groups etc.) with an optional count. */
export function SectionTitle({ children, count, live }: { children: ReactNode; count?: number; live?: boolean }) {
  return (
    <h2 className="section-title flex items-center gap-2 text-sm font-semibold text-muted">
      {live && <LiveDot />}
      {children}
      {count !== undefined && (
        <span className="section-count rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium tabular-nums text-text">{count}</span>
      )}
    </h2>
  );
}

/* ---------------------------------------------------------------- Icons
   One set: 16px, 1.5 stroke, current text colour. Transport glyphs are the icon language. */
const iconPaths = {
  play: <path d="M7 4.5v15l12-7.5z" />,
  next: (
    <>
      <path d="M5 5v14l10-7z" />
      <path d="M19 5v14" />
    </>
  ),
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" />,
  note: (
    <>
      <path d="M9 18V5l10-2v13" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="16.5" cy="16" r="2.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  noteSolid: (
    <path fill="currentColor" stroke="none" d="M9 4.5l11-2.2v13.2a3.2 3.2 0 1 1-2.2-3V6.9L11.2 8.2v9.3a3.2 3.2 0 1 1-2.2-3z" />
  ),
  clockSolid: (
    <path
      fill="currentColor"
      stroke="none"
      fillRule="evenodd"
      d="M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19zm-1.1 4.5v6l4.6 2.8 1-1.7-3.4-2V7z"
    />
  ),
  playSolid: <path fill="currentColor" stroke="none" d="M6 3.5v17l14-8.5z" />,
  micSolid: (
    <>
      <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor" stroke="none" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3.5" />
    </>
  ),
  speakerSolid: <path fill="currentColor" stroke="none" d="M3 9h4l6-5v16l-6-5H3zM16 8.5a5 5 0 0 1 0 7l-1.4-1.4a3 3 0 0 0 0-4.2z" />,
  pause: (
    <>
      <path d="M8 5v14M16 5v14" />
    </>
  ),
  prev: (
    <>
      <path d="M19 5v14L9 12z" />
      <path d="M5 5v14" />
    </>
  ),
  volume: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  volumeLow: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4 4 0 0 1 0 6" />
    </>
  ),
  mute: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    </>
  ),
  expand: <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />,
  shrink: <path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7" />,
  fullscreen: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.8" fill="currentColor" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5.5 5.5" />
    </>
  ),
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  timer: (
    <>
      <circle cx="12" cy="13.5" r="7.5" />
      <path d="M12 9.5v4l2.5 1.5M9.5 2.5h5" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  headphones: <path d="M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z" />,
  window: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <path d="M3.5 8.5h17" />
    </>
  ),
  trophy: <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20h7M10 17h4" />,
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </>
  ),
};
export function Icon({ name, size = 16, className }: { name: keyof typeof iconPaths; size?: number; className?: string }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5 * (24 / size)}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("icon shrink-0", className)}
    >
      {iconPaths[name]}
    </svg>
  );
}

/** Pulsing "on air" dot. Decorative; pair it with text. */
export function LiveDot({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("live-dot relative inline-flex size-2 shrink-0", className)}>
      <span className="absolute inset-0 animate-ping rounded-full bg-live opacity-60 motion-reduce:hidden" />
      <span className="relative inline-flex size-2 rounded-full bg-live" />
    </span>
  );
}

export function Avatar({ url, name, size = 40 }: { url: string | null; name: string; size?: number }) {
  const initials = name.trim().slice(0, 2).toUpperCase() || "?";
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- external, user-provided URLs
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      className="avatar shrink-0 rounded-full border border-border object-cover"
      style={{ width: size, height: size }}
      referrerPolicy="no-referrer"
    />
  ) : (
    <span
      aria-hidden
      className="avatar avatar-initials inline-flex shrink-0 items-center justify-center rounded-full border border-accent-2/40 bg-accent-2/15 font-semibold text-accent-3"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}
