import { ButtonLink, Card } from "@/components/ui";

export default function NotFound() {
  return (
    <Card className="mx-auto max-w-md space-y-4 text-center">
      <p className="text-5xl font-bold text-gradient">404</p>
      <p className="text-muted">Page not found · Сторінку не знайдено</p>
      <ButtonLink href="/" variant="secondary">
        ← Home · На головну
      </ButtonLink>
    </Card>
  );
}
