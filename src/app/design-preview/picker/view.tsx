"use client";
/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
// The song finder's results with fake versions (the real search calls YouTube/LRCLIB).
import { useState } from "react";
import { Badge, Button, Icon } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { VideoChoices } from "@/components/karaoke/song-picker";
import type { TrackVideo } from "@/lib/youtube/match";
import { fakeKaraokeVideos, fakeVideos } from "../_data";

export function PickerPreview({ t }: { t: Dictionary["songPicker"] }) {
  const [o, setO] = useState<TrackVideo | null>(fakeVideos[0]);
  const [m, setM] = useState<TrackVideo | null>(fakeKaraokeVideos[0]);
  return (
    <div className="song-picker space-y-3">
      <Button type="button" variant="secondary">
        <Icon name="search" />
        {t.refind}
      </Button>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <section className="picker-list space-y-2 rounded-lg border border-accent/40 bg-surface p-3">
          <h3 className="font-semibold">{t.singerTitle}</h3>
          <p className="text-xs text-muted">{t.singerHint.replace("{len}", "03:34")}</p>
          <VideoChoices
            videos={fakeVideos}
            selected={o}
            noneLabel={t.none}
            previewLabel={t.preview}
            badge={() => (
              <Badge tone="success">
                <Icon name="check" size={12} />
              </Badge>
            )}
            onChange={setO}
          />
        </section>
        <section className="picker-list space-y-2 rounded-lg border border-border bg-surface p-3">
          <h3 className="font-semibold">{t.minusTitle}</h3>
          <p className="text-xs text-muted">{t.minusHint}</p>
          <VideoChoices videos={fakeKaraokeVideos} selected={m} noneLabel={t.none} previewLabel={t.preview} onChange={setM} />
        </section>
      </div>
    </div>
  );
}
