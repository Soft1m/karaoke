"use client";
import { useState } from "react";
import { Button } from "./index";

/**
 * Submit button for a destructive server-action form: the first click arms it (label changes to `confirmLabel`),
 * the second one submits. Losing focus disarms it.
 */
export function ConfirmSubmit({ label, confirmLabel, variant = "danger" }: { label: string; confirmLabel: string; variant?: "danger" | "secondary" }) {
  const [armed, setArmed] = useState(false);
  return (
    <Button
      // Switching the type on the second click lets the browser submit the form natively (works with server actions).
      type={armed ? "submit" : "button"}
      variant={variant}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (!armed) setArmed(true);
      }}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}
