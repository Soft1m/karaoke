"use client";
/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
// Static copy of the Go-live panel in its "live" state (the real one needs a microphone and LiveKit).
import { useState } from "react";
import { Button, LiveDot, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { LevelMeter, NoiseSwitch, Slider } from "@/components/live/go-live";
import type { NoiseMode } from "@/components/live/voice-chain";

export function RecorderPreview({ t }: { t: Dictionary["live"] }) {
  const [gate, setGate] = useState(true);
  const [noise, setNoise] = useState<NoiseMode>("standard");
  const [db, setDb] = useState(-48);
  return (
    <section className="recorder golive space-y-3 rounded-lg border border-danger/60 bg-danger/5 p-4 text-sm sm:p-5">
      <style>{`.rec-meter:first-child{--level:.58!important}.rec-meter:nth-child(2){--level:.36!important}`}</style>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 text-base font-semibold text-danger">
          <LiveDot /> {t.onAir}
        </span>
        <Button variant="secondary" className="ml-auto">
          {t.stop}
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <LevelMeter label={t.micLevel} icon="micSolid" t={t} meterRef={{ current: null }} />
        <LevelMeter label={t.musicLevel} icon="noteSolid" t={t} meterRef={{ current: null }} />
        <div className="space-y-2 sm:col-span-2">
          <NoiseSwitch value={noise} onChange={setNoise} t={t}>
            {noise === "krisp" && <p className="text-sm font-medium text-muted">{t.krispStarting}</p>}
          </NoiseSwitch>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={gate} onChange={(e) => setGate(e.target.checked)} />
            {t.noiseGate}
            <span className={cn("ml-1 rounded px-1.5 text-sm", "bg-success/15 text-success")}>{t.gateOpen}</span>
          </label>
          <Slider label={t.gateThreshold} value={db} min={-70} max={-20} step={1} suffix=" dB" onChange={setDb} />
          <p className="text-sm text-muted">{t.gateHint}</p>
        </div>
        <p className="text-sm text-muted sm:col-span-2">{t.hostMixes}</p>
      </div>
    </section>
  );
}
