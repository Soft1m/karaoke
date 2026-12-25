"use client";
import { startTransition, useEffect, useState, type FormEvent } from "react";

/**
 * Submits a form to a useActionState dispatcher without React 19's automatic
 * form reset, so typed values survive validation errors.
 */
export function submitWith(dispatch: (fd: FormData) => void, transform?: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    transform?.(fd);
    startTransition(() => dispatch(fd));
  };
}

/**
 * React sometimes leaves a finished server action on screen as "pending": the answer has arrived, but nothing tells
 * React to draw it until some other state changes. So while an action is pending, change a state every half second.
 */
export function useUnstick(pending: boolean) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [pending]);
}
