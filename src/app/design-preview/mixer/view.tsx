"use client";
/** DESIGN PREVIEW SCAFFOLDING — the host mixer with fake, static levels. Remove before shipping. */
import { useRef, useState } from "react";
import { HostMixer, type MixSettings } from "@/app/admin/stage/host-mixer";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { Badge, LiveDot } from "@/components/ui";

export function MixerPreview({ t }: { t: Dictionary["live"] }) {
  const [s, setS] = useState<MixSettings>({ volume: 100, voiceVol: 140, musicVol: 80, syncMs: 80 });
  const voice = useRef<HTMLDivElement>(null);
  const music = useRef<HTMLDivElement>(null);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 font-semibold text-live">
          <LiveDot /> {t.onAir}
        </span>
        <span className="font-semibold">Оксана_Шум</span>
        <span className="text-muted">Зорі над Дніпром — Лумо-бенд</span>
        <Badge tone="success">{t.modeSinger}</Badge>
      </div>
      {/* fixed levels instead of the audio loop */}
      <style>{`.mixer-meter--voice{--level:.64!important}.mixer-meter--music{--level:.42!important}`}</style>
      <HostMixer t={t} settings={s} update={(p) => setS((x) => ({ ...x, ...p }))} voiceRef={voice} musicRef={music} latencyMs={120} />
    </div>
  );
}
