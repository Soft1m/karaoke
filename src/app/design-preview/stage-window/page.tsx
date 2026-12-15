/** DESIGN PREVIEW SCAFFOLDING — the pop-out stage window broadcast to Discord. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { fakeQueue } from "../_data";
import { StageWindowView } from "./view";

export default async function StageWindowPreview() {
  const { t } = await getDictionary();
  const p = fakeQueue[0];
  return <StageWindowView t={t.live} k={t.karaoke} performers={p.owner_display_name} song={`${p.song_title} — ${p.artist}`} />;
}
