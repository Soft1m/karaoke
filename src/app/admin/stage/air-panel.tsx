"use client";
import { Badge, Button, Card } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";

export type AirPerformer = { identity: string; performers: string; song: string; performanceId: string | null };

/** Who is connected and who is on air. Exactly one performer (or nobody) is heard and shown. */
export function AirPanel({
  live,
  onAir,
  performingId,
  manual,
  t,
  onPick,
  onFollow,
}: {
  live: AirPerformer[];
  onAir: string | null;
  performingId: string | null;
  /** The host overrides the queue at the moment. */
  manual: boolean;
  t: Dictionary["live"];
  onPick: (identity: string | null) => void;
  onFollow: () => void;
}) {
  return (
    <Card className="air-panel space-y-3">
      <div>
        <h2 className="font-semibold">{t.airTitle}</h2>
        <p className="text-sm text-muted">{manual ? t.airManual : t.airAuto}</p>
      </div>
      <ul className="space-y-2">
        {live.map((l) => {
          const isOn = l.identity === onAir;
          return (
            <li key={l.identity} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-2">
              <div className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {l.performers}
                  <Badge tone={isOn ? "success" : "neutral"}>{isOn ? t.onAir : t.offAir}</Badge>
                  {performingId !== null && l.performanceId === performingId && <Badge tone="accent">{t.airTurn}</Badge>}
                </p>
                <p className="text-sm text-muted">{l.song}</p>
              </div>
              <Button
                variant={isOn ? "secondary" : "primary"}
                aria-label={format(isOn ? t.takeOffFor : t.putOnFor, { name: l.performers })}
                onClick={() => onPick(isOn ? null : l.identity)}
              >
                {isOn ? t.takeOff : t.putOn}
              </Button>
            </li>
          );
        })}
      </ul>
      {manual && (
        <Button size="sm" variant="secondary" onClick={onFollow}>
          {t.airFollow}
        </Button>
      )}
      <p role="status" className="sr-only">
        {onAir ? format(t.airNow, { name: live.find((l) => l.identity === onAir)?.performers ?? "" }) : t.airNobody}
      </p>
    </Card>
  );
}
