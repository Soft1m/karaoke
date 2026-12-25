import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getNotes } from "@/lib/data/notes";
import type { Enums } from "@/lib/supabase/database.types";

export type QueueItem = {
  id: string;
  song_title: string;
  artist: string;
  performance_type: Enums<"performance_type">;
  queue_status: Enums<"queue_status">;
  queue_position: number;
  owner_user_id: string | null;
  owner_display_name: string;
  avatar_url: string | null;
  participants: { user_id: string | null; display_name: string }[];
};

export type AdminQueueItem = QueueItem & {
  track_url: string;
  source_platform: string;
  application_status: Enums<"application_status">;
  additional_notes: string | null;
};

const BASE_SELECT =
  "id, song_title, artist, performance_type, queue_status, queue_position, owner_user_id, owner_display_name, " +
  "profiles(avatar_url), performance_participants(user_id, display_name, created_at)";

type Row = Omit<QueueItem, "avatar_url" | "participants"> & {
  profiles: { avatar_url: string | null } | null;
  performance_participants: { user_id: string | null; display_name: string; created_at: string }[];
};

function mapRow<T extends Row>(row: T) {
  const { profiles, performance_participants, ...rest } = row;
  return {
    ...rest,
    avatar_url: profiles?.avatar_url ?? null,
    participants: [...performance_participants]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map(({ user_id, display_name }) => ({ user_id, display_name })),
  };
}

/** Public queue: approved performances in queue order (RLS-filtered). */
export async function getQueue(eventId: string): Promise<QueueItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("performances")
    .select(BASE_SELECT)
    .eq("event_id", eventId)
    .eq("application_status", "approved")
    .order("queue_position", { ascending: true })
    .returns<Row[]>();
  return (data ?? []).map(mapRow);
}

/** Admin queue: also returns the track link and notes. Throws when the read fails, so an outage never looks like an empty queue. */
export async function getAdminQueue(eventId: string): Promise<AdminQueueItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("performances")
    .select(`${BASE_SELECT}, track_url, source_platform, application_status`)
    .eq("event_id", eventId)
    .in("application_status", ["approved", "pending"])
    .order("queue_position", { ascending: true })
    .returns<(Row & Pick<AdminQueueItem, "track_url" | "source_platform" | "application_status">)[]>();
  if (error) throw error;
  const notes = await getNotes(data.map((r) => r.id));
  return data.map((r) => ({ ...mapRow(r), additional_notes: notes.get(r.id) ?? null }));
}

/** Splits a queue into the sections shown on the public pages. */
export function groupQueue<T extends QueueItem>(items: T[]) {
  return {
    performing: items.find((i) => i.queue_status === "performing") ?? null,
    next: items.find((i) => i.queue_status === "next") ?? null,
    waiting: items.filter((i) => i.queue_status === "waiting"),
    done: items.filter((i) => i.queue_status === "completed" || i.queue_status === "skipped"),
  };
}
