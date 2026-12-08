"use client";
import { startTransition, type FormEvent } from "react";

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
