"use client";
import type { CSSProperties, RefObject } from "react";
import { Button, Card } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { Slider } from "@/components/live/go-live";
import { Knob, LevelBar, VuMeter } from "@/components/player/controls";

export type MixSettings = { volume: number; voiceVol: number; musicVol: number; syncMs: number };

/**
 * The host's own mix (presentational). Levels arrive as the CSS variable --level on the two meter
 * wrappers (voiceRef / musicRef), written by the audio loop in HostStage.
 * Two renderings share the same state: plain sliders (A–D) and the hardware strip (E, `e-only`).
 */
export function HostMixer({
  t,
  settings,
  update,
  voiceRef,
  musicRef,
  latencyMs,
}: {
  t: Dictionary["live"];
  settings: MixSettings;
  update: (patch: Partial<MixSettings>) => void;
  voiceRef: RefObject<HTMLDivElement | null>;
  musicRef: RefObject<HTMLDivElement | null>;
  latencyMs: number | null;
}) {
  const zero = { "--level": 0 } as CSSProperties;
  return (
    <Card className="mixer space-y-3">
      <div className="mixer-head">
        <h3 className="font-semibold">{t.hostMixTitle}</h3>
        <p className="text-xs text-muted">{t.hostMixHint}</p>
      </div>

      <div className="mixer-deck grid gap-3 sm:grid-cols-2">
        <div ref={voiceRef} style={zero} className="mixer-meter mixer-meter--voice">
          <div className="not-e">
            <LevelBar label={t.micLevel} />
          </div>
          <div className="e-only">
            <VuMeter label={t.micLevel} icon="micSolid" low={t.vuLow} high={t.vuHigh} />
          </div>
        </div>
        <div ref={musicRef} style={zero} className="mixer-meter mixer-meter--music">
          <div className="not-e">
            <LevelBar label={t.musicLevel} />
          </div>
          <div className="e-only">
            <VuMeter label={t.musicLevel} icon="noteSolid" low={t.vuLow} high={t.vuHigh} />
          </div>
        </div>

        <div className="not-e contents">
          <Slider label={t.micVolume} value={settings.voiceVol} min={0} max={400} step={10} suffix="%" onChange={(v) => update({ voiceVol: v })} />
          <Slider label={t.trackVolume} value={settings.musicVol} min={0} max={300} step={5} suffix="%" onChange={(v) => update({ musicVol: v })} />
          <Slider label={t.hostSync} value={settings.syncMs} min={-300} max={500} step={10} suffix=" ms" onChange={(v) => update({ syncMs: v })} />
          <Slider label={t.masterVolume} value={settings.volume} min={0} max={150} step={5} suffix="%" onChange={(v) => update({ volume: v })} />
        </div>

        <div className="e-only mixer-knobs">
          <Knob className="knob--voice" label={t.knobVoice} ariaLabel={t.micVolume} value={settings.voiceVol} min={0} max={400} step={10} suffix="%" onChange={(v) => update({ voiceVol: v })} />
          <Knob className="knob--music" label={t.knobMusic} ariaLabel={t.trackVolume} value={settings.musicVol} min={0} max={300} step={5} suffix="%" onChange={(v) => update({ musicVol: v })} />
          <Knob className="knob--sync" label={t.knobSync} ariaLabel={t.hostSync} value={settings.syncMs} min={-300} max={500} step={10} suffix=" ms" onChange={(v) => update({ syncMs: v })} />
          <Knob className="knob--master" readoutIcon="speakerSolid" label={t.knobMaster} ariaLabel={t.masterVolume} value={settings.volume} min={0} max={150} step={5} suffix="%" size="lg" onChange={(v) => update({ volume: v })} />
        </div>
      </div>

      <p className="text-xs text-muted">{t.hostSyncHint}</p>
      {latencyMs != null && latencyMs !== settings.syncMs && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted">{t.latencyHint.replace("{ms}", String(latencyMs))}</span>
          <Button size="sm" variant="secondary" onClick={() => update({ syncMs: latencyMs })}>
            {t.applyLatency}
          </Button>
        </div>
      )}
    </Card>
  );
}
