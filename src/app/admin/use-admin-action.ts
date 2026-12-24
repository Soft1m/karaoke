"use client";
import { useEffect, useRef, useState, useTransition } from "react";

/** A server action that calls redirect() rejects on the client after the navigation has already started. */
const isRedirect = (e: unknown) => String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_REDIRECT");

/**
 * Runs one admin server action at a time and reports how it went.
 *  - a second click is ignored while the first is in flight (the ref closes the gap before `pending` re-renders);
 *  - keyboard focus comes back afterwards: a disabled button drops focus to <body>. If the button is gone, focus goes
 *    to its nearest [data-action-scope] (e.g. the queue row).
 */
export function useAdminAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const [done, setDone] = useState(false);
  const running = useRef(0);
  const trigger = useRef<HTMLElement | null>(null);
  const scope = useRef<HTMLElement | null>(null);

  const run = (fn: () => Promise<{ ok: boolean }>, opts: { onFail?: () => void; /** Line up behind a running action instead of being ignored. */ queue?: boolean } = {}) => {
    if (running.current > 0 && !opts.queue) return;
    running.current += 1;
    const el = document.activeElement;
    trigger.current = el instanceof HTMLElement && el !== document.body ? el : null;
    scope.current = trigger.current?.closest<HTMLElement>("[data-action-scope]") ?? null;
    setError(false);
    setDone(false);
    start(async () => {
      let ok = false;
      try {
        ok = (await fn()).ok;
      } catch (e) {
        ok = isRedirect(e);
      }
      running.current -= 1;
      setError(!ok);
      setDone(ok);
      if (!ok) opts.onFail?.();
    });
  };

  useEffect(() => {
    if (pending || !trigger.current) return;
    const target = trigger.current.isConnected ? trigger.current : scope.current;
    trigger.current = null;
    if (document.activeElement === document.body && target?.isConnected) target.focus({ preventScroll: true });
  }, [pending]);

  return { pending, error, done, run };
}

/** For useActionState: a dropped connection becomes the form's own error, so nothing the admin typed is lost. */
export function guarded<S>(action: (prev: S, fd: FormData) => Promise<S>, failed: S) {
  return async (prev: S, fd: FormData): Promise<S> => {
    try {
      return await action(prev, fd);
    } catch (e) {
      if (isRedirect(e)) return prev;
      return failed;
    }
  };
}

/** After a failed submit, moves focus to the first invalid field so the error is found and announced. */
export function useFocusInvalid(state: unknown, failed: boolean) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (failed) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state, failed]);
  return formRef;
}
