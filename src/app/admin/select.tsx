import type { ComponentProps } from "react";
import { cn } from "@/components/ui";

/** Native select with the same border and focus ring as <Input>. */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-11 w-full rounded-md border border-border-strong bg-bg/60 px-3 text-text transition-[border-color,box-shadow] focus:border-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent/35",
        className,
      )}
      {...props}
    />
  );
}
