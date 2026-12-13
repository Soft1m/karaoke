import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { requireAdmin } from "@/lib/data/session";
import { HostStage } from "../host-stage";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.live.outputTitle };
}

/** Bare stage window (picture + caption + sound) to share in Discord via Go Live. */
export default async function StageOutputPage() {
  const [{ t }] = await Promise.all([getDictionary(), requireAdmin()]);
  return <HostStage t={t.live} k={t.karaoke} variant="output" />;
}
