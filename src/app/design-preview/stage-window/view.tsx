"use client";
/** DESIGN PREVIEW SCAFFOLDING — mirrors HostStage variant="output" (connected, lyrics view). Remove before shipping. */
import { LyricsView } from "@/components/karaoke/lyrics-view";
import { Caption } from "@/app/admin/stage/host-stage";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { FROZEN_MS, fakeLines } from "../_data";

// LyricsView only re-applies the fill when it changes, so a perfectly frozen clock never paints it: wobble by 40 ms.
const wobble = () => FROZEN_MS + (Math.floor(performance.now() / 100) % 2) * 40;

export function StageWindowView({ t, k, performers, song }: { t: Dictionary["live"]; k: Dictionary["karaoke"]; performers: string; song: string }) {
  return (
    <div className="fixed inset-0 z-[100] bg-black text-text">
      <div className="relative h-full w-full overflow-hidden bg-black bg-[radial-gradient(ellipse_at_center,rgb(109_108_247/0.14),transparent_70%)]">
        <LyricsView lines={fakeLines} getMs={wobble} labels={{ getReady: k.getReady, end: k.end }} className="h-full" />
        <Caption performers={performers} song={song} label={t.nowSinging} big />
      </div>
    </div>
  );
}
