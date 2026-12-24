"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { lazyClient } from "@/lib/supabase/lazy-client";
import { Button, Field, Input } from "@/components/ui";
import { format } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { isDefaultDisplayName, safeNextPath } from "@/lib/domain/auth";

const RESEND_SECONDS = 60;

export function LoginForm({ t, next, linkFailed }: { t: Dictionary["login"]; next: string; /** The visitor came from an expired or used email link. */ linkFailed?: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    void lazyClient().catch(() => {});
  }, []);
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  function errorMessage(err: { status?: number; code?: string; name?: string } | null, fallback: string) {
    // supabase-js returns (does not throw) network failures; its own message is English only.
    if (err?.status === 0 || err?.name === "AuthRetryableFetchError") return t.networkError;
    // Email sending has its own, hourly limit: "wait a minute" would be wrong advice.
    if (err?.code === "over_email_send_rate_limit") return t.emailRateLimited;
    if (err?.status === 429 || err?.code?.includes("rate_limit")) return t.rateLimited;
    return fallback;
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError(t.invalidEmail);
      return;
    }
    setBusy(true);
    setError(null);
    // A thrown network error must not leave the button stuck on "Sending…".
    const { error: err } = await lazyClient()
      .then((supabase) =>
        supabase.auth.signInWithOtp({
          email: value,
          options: {
            shouldCreateUser: true,
            // Fallback when the email template contains a link instead of a code
            emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}`,
          },
        }),
      )
      .catch(() => ({ error: { status: 0 } as { status?: number; code?: string; name?: string } }));
    setBusy(false);
    if (err) {
      setError(errorMessage(err, t.sendFailed));
      return;
    }
    setEmail(value);
    setStep("code");
    setCooldown(RESEND_SECONDS);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const token = code.replace(/\s/g, "");
    if (!/^\d{6,10}$/.test(token)) {
      setError(t.invalidCode);
      return;
    }
    setBusy(true);
    setError(null);
    const supabase = await lazyClient().catch(() => null);
    const res = await supabase?.auth.verifyOtp({ email, token, type: "email" }).catch(() => null);
    if (!supabase || !res) {
      setBusy(false);
      setError(t.networkError);
      return;
    }
    const { data, error: err } = res;
    if (err || !data.user) {
      setBusy(false);
      setError(errorMessage(err, t.invalidCode));
      return;
    }
    // First sign-in: ask for a display name, and remember where the member was going (e.g. the application form)
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("id", data.user.id)
      .maybeSingle();
    const target = profile && isDefaultDisplayName(profile.display_name) ? `/me/profile?welcome=1${next === "/" ? "" : `&next=${encodeURIComponent(next)}`}` : next;
    router.replace(safeNextPath(target));
    router.refresh();
  }

  if (step === "email") {
    return (
      <form onSubmit={sendCode} className="space-y-4" noValidate>
        {linkFailed && (
          <p role="alert" className="rounded-md border border-danger/40 bg-danger/5 p-3 text-sm text-danger">
            {t.linkFailed}
          </p>
        )}
        <Field label={t.emailLabel} htmlFor="email" error={error ?? undefined}>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoFocus
            required
            placeholder={t.emailPlaceholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? "email-error" : undefined}
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? t.sending : t.sendCode}
        </Button>
        <p className="text-sm text-muted">{t.privacyNote}</p>
      </form>
    );
  }

  return (
    <form onSubmit={verify} className="space-y-4" noValidate>
      <p className="text-sm text-muted">
        {t.codeSentTo} <span className="font-medium text-text">{email}</span>
      </p>
      <p className="rounded-md border border-accent/30 bg-accent/5 p-3 text-sm">{t.linkHint}</p>
      <Field label={t.codeLabel} htmlFor="code" error={error ?? undefined}>
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={12}
          className="text-center font-mono text-2xl tracking-[0.4em]"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, ""))}
          aria-invalid={!!error}
          aria-describedby={error ? "code-error" : undefined}
        />
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? t.verifying : t.verify}
      </Button>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <button
          type="button"
          className="text-muted hover:text-text"
          onClick={() => {
            setStep("email");
            setCode("");
            setError(null);
          }}
        >
          {t.useAnotherEmail}
        </button>
        <button
          type="button"
          className="text-accent disabled:text-muted"
          disabled={cooldown > 0 || busy}
          onClick={() => sendCode()}
        >
          {cooldown > 0 ? format(t.resendIn, { s: cooldown }) : t.resend}
        </button>
      </div>
    </form>
  );
}
