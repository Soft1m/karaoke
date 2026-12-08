"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { cancelApplication } from "./actions";

export function CancelApplicationButton({ id, label, confirmLabel }: { id: string; label: string; confirmLabel: string }) {
  const [armed, setArmed] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="danger"
      disabled={pending}
      onBlur={() => setArmed(false)}
      onClick={() => (armed ? start(() => cancelApplication(id)) : setArmed(true))}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}
