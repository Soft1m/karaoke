/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { Button, Card, Field, Input } from "@/components/ui";
import { LoginForm } from "@/app/login/login-form";

/** Step 1 is the real form; step 2 is a static copy of its markup (the real one needs a sent code). */
export default async function LoginPreview({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const { t } = await getDictionary();
  const { step } = await searchParams;
  const l = t.login;
  return (
    <div className="mx-auto max-w-md pt-4 sm:pt-10">
      <Card glow className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">{l.title}</h1>
          <p className="text-sm text-muted">{l.subtitle}</p>
        </div>
        {step === "code" ? (
          <div className="space-y-4">
            <p className="text-sm text-muted">
              {l.codeSentTo} <span className="font-medium text-text">lisova@example.com</span>
            </p>
            <p className="rounded-md border border-accent/30 bg-accent/5 p-3 text-sm">{l.linkHint}</p>
            <Field label={l.codeLabel} htmlFor="code">
              <Input id="code" inputMode="numeric" defaultValue="482 913" className="text-center font-mono text-2xl tracking-[0.4em]" />
            </Field>
            <Button size="lg" className="w-full">
              {l.verify}
            </Button>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="text-muted">{l.useAnotherEmail}</span>
              <span className="text-accent">{l.resend}</span>
            </div>
          </div>
        ) : (
          <LoginForm t={l} next="/" />
        )}
      </Card>
    </div>
  );
}
