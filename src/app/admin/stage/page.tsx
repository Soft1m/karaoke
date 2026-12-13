import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { requireAdmin } from "@/lib/data/session";
import { PageHeader } from "@/components/ui";
import { HostStage } from "./host-stage";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.live.stageTitle };
}

export default async function AdminStagePage() {
  const [{ t }] = await Promise.all([getDictionary(), requireAdmin()]);
  return (
    <div className="space-y-4">
      <PageHeader title={t.live.stageTitle} />
      <HostStage t={t.live} k={t.karaoke} />
    </div>
  );
}
