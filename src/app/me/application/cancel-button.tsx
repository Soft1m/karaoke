"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { cancelApplication } from "./actions";

export function CancelApplicationButton({ id, label, confirmLabel, failedLabel }: { id: string; label: string; confirmLabel: string; failedLabel: string }) {
  const [armed, setArmed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        variant="danger"
        disabled={pending}
        onBlur={() => setArmed(false)}
        onClick={() => {
          if (!armed) return setArmed(true);
          setFailed(false);
          start(async () => {
            const r = await cancelApplication(id).catch(() => ({ ok: false }));
            setArmed(false);
            setFailed(!r.ok);
          });
        }}
      >
        {armed ? confirmLabel : label}
      </Button>
      {failed && (
        <p role="alert" className="text-sm text-danger">
          {failedLabel}
        </p>
      )}
    </div>
  );
}
