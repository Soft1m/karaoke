import { ButtonLink, Card } from "@/components/ui";

export default function NotFound() {
  return (
    <Card className="mx-auto max-w-md space-y-4 text-center">
      {/* Plain accent ink: the brand gradient is "none" in the player and admin looks, which made the number invisible. */}
      <p className="display-type text-6xl text-accent">404</p>
      <h1 className="text-lg font-semibold">Page not found · Сторінку не знайдено</h1>
      <ButtonLink href="/" variant="secondary">
        ← Home · На головну
      </ButtonLink>
    </Card>
  );
}
