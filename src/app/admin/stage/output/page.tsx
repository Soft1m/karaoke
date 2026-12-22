import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { getActiveEvent } from "@/lib/data/events";
import { requireAdmin } from "@/lib/data/session";
import { HostStage } from "../host-stage";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.live.outputTitle };
}

/** Bare stage window (picture + caption + sound) to share in Discord via Go Live. */
export default async function StageOutputPage() {
  const [{ t }, event] = await Promise.all([getDictionary(), getActiveEvent(), requireAdmin()]);
  return <HostStage t={t.live} k={t.karaoke} variant="output" eventId={event?.id ?? null} />;
}
