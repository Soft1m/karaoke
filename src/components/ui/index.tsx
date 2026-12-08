import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/* ---------------------------------------------------------------- Button */
type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const variantClass: Record<Variant, string> = {
  primary:
    "bg-accent text-inverse font-semibold hover:bg-accent-hover glow disabled:opacity-50 disabled:shadow-none",
  secondary:
    "bg-surface-2 text-text border border-border-strong hover:border-accent/60 hover:text-accent disabled:opacity-50",
  ghost: "text-muted hover:text-text hover:bg-surface-2 disabled:opacity-50",
  danger: "bg-danger/10 text-danger border border-danger/40 hover:bg-danger/20 disabled:opacity-50",
};
const sizeClass: Record<Size, string> = {
  sm: "h-9 px-3 text-sm",
  md: "h-11 px-4 text-sm",
  lg: "h-12 px-6 text-base",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-md transition-colors duration-150 select-none cursor-pointer disabled:cursor-not-allowed",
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
        "rounded-lg border border-border bg-surface/90 backdrop-blur-sm p-5 sm:p-6",
        glow && "border-accent/50 glow",
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cn("text-lg font-semibold tracking-tight", className)} {...props} />;
}

/* ---------------------------------------------------------------- Form */
const inputBase =
  "w-full rounded-md border border-border bg-bg/60 px-3 text-text placeholder:text-muted/70 transition-colors focus:border-accent focus:outline-none aria-[invalid=true]:border-danger";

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
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium">
        {label}
        {optionalLabel && <span className="ml-1.5 font-normal text-muted">({optionalLabel})</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-sm text-muted">{hint}</p>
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
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        toneClass[tone],
        className,
      )}
      {...props}
    />
  );
}

/* ---------------------------------------------------------------- Layout helpers */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      {children}
    </div>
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
      className="shrink-0 rounded-full border border-border object-cover"
      style={{ width: size, height: size }}
      referrerPolicy="no-referrer"
    />
  ) : (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full border border-accent-2/40 bg-accent-2/15 font-semibold text-accent-3"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}
